import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import app from './app';
import { ensureAuthSchema } from './lib/authSchema';
import { ensureSubjectAccessSchema } from './lib/subjectAccess';

const fixture = vi.hoisted(() => ({ db: undefined as PGlite | undefined }));

vi.mock('./lib/db', () => {
  async function query(sql: string, params?: unknown[]) {
    if (!fixture.db) throw new Error('Banco de teste não iniciado.');
    if (!params && sql.includes(';')) return fixture.db.exec(sql);
    const result = await fixture.db.query(sql, params);
    return { ...result, rowCount: result.rows.length || result.affectedRows || 0 };
  }

  return { pool: { query, connect: async () => ({ query, release() {} }) } };
});

vi.mock('./lib/rateLimit', () => ({
  createRateLimiter: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  initRedis: async () => {},
}));

beforeAll(async () => {
  vi.stubEnv('JWT_SECRET', 'isolated-test-key-for-classhub');
  fixture.db = new PGlite();
  const schema = await readFile('../database/schema.sql', 'utf8');
  await fixture.db.exec(schema.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/, ''));
  await ensureAuthSchema();
}, 45_000);

afterAll(async () => {
  await fixture.db?.close();
  vi.unstubAllEnvs();
});

async function account(email: string, subjectName?: string) {
  const agent = request.agent(app);
  const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.token;
  const post = (route: string) => agent.post('/api' + route).set('X-CSRF-Token', csrf);
  const registered = await post('/auth/register').send({
    email,
    name: email.split('@')[0],
    role: subjectName ? 'PROFESSOR' : 'ALUNO',
    password: 'Mn!7zG#4pQ$4kR',
    subjectName,
    institutionCode: subjectName ? 'NASSAU14' : undefined,
  }).expect(201);
  return {
    id: registered.body.user.id,
    get: (route: string) => agent.get('/api' + route),
    patch: (route: string) => agent.patch('/api' + route).set('X-CSRF-Token', csrf),
    remove: (route: string) => agent.delete('/api' + route).set('X-CSRF-Token', csrf),
    post,
  };
}

it('isola duas turmas, preserva a nota anterior no reenvio e limita o CSV ao professor responsável', async () => {
  const professorA = await account('professor-a@example.com', 'Turma A');
  const professorB = await account('professor-b@example.com', 'Turma B');
  const studentA = await account('aluno-a@example.com');
  const studentB = await account('aluno-b@example.com');
  const subjectA = (await professorA.get('/subjects').expect(200)).body[0].id;
  const subjectB = (await professorB.get('/subjects').expect(200)).body[0].id;

  await fixture.db!.query('INSERT INTO notes(user_id,subject_id,content) VALUES($1,$2,$3)', [
    studentA.id, subjectA, 'Rascunho anterior à migração',
  ]);
  await ensureSubjectAccessSchema();
  expect((await studentA.get('/subjects').expect(200)).body.map(({ id }: { id: string }) => id)).toEqual([subjectA]);
  await professorB.post(`/subjects/${subjectB}/enrollments`).send({ email: 'aluno-b@example.com' }).expect(201);
  await professorB.get(`/subjects/${subjectA}/enrollments`).expect(404);

  const work = (await professorA.post('/assignments').send({
    subjectId: subjectA, title: 'Entrega da turma A', dueDate: '2099-12-31T12:00:00Z', maxScore: 20,
  }).expect(201)).body;
  expect((await studentB.get('/assignments').expect(200)).body).toEqual([]);
  await professorB.get(`/assignments/${work.id}/submissions`).expect(404);
  await studentB.get(`/notes/${subjectA}`).expect(404);

  const filePaths: string[] = [];
  try {
    const upload = async (name: string) => {
      const response = await studentA.post(`/assignments/${work.id}/submit`)
        .attach('file', Buffer.from('Arquivo de teste'), name).expect(201);
      filePaths.push(response.body.file_path);
      return response.body;
    };
    const first = await upload('versao-1.pdf');
    const route = `/assignments/submissions/${first.id}`;
    await professorB.patch(route).send({ score: 15, version: 1 }).expect(404);
    await professorA.patch(route).send({ score: 21, version: 1 }).expect(400);
    await professorA.patch(route).send({ score: 15, version: 1 }).expect(200);

    const csv = (await professorA.get('/grades/export').expect(200)).text;
    expect(csv).toMatch(/aluno-a@example\.com.*;7\.5/);
    expect(csv).not.toMatch(/aluno-b@example\.com|Turma B/);

    const second = await upload('versao-2.pdf');
    expect(second).toMatchObject({ version: 2, score: null });
    await professorA.patch(route).send({ score: 19, version: 1 }).expect(409);
    const history = (await studentA.get(route + '/history').expect(200)).body;
    expect(history[0]).toMatchObject({ file_name: 'versao-1.pdf', score: '15.00' });

    await professorA.remove(`/subjects/${subjectA}/enrollments/${studentA.id}`).expect(204);
    await ensureSubjectAccessSchema();
    expect((await studentA.get('/subjects').expect(200)).body).toEqual([]);
  } finally {
    const { unlink } = await import('node:fs/promises');
    await Promise.all(filePaths.map((file) => unlink(file)));
  }
}, 45_000);

