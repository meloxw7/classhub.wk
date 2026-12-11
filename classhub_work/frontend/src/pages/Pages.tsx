import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Check,
  Download,
  FileText,
  Plus,
  Send,
  Share2,
  Upload,
  X,
  CalendarPlus,
  CalendarDays,
  BookOpen,
  Link2,
  Video,
  ClipboardCheck,
  Loader2,
  Trash2,
  ArrowRight,
} from 'lucide-react';

import { api, downloadFile, fileUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { enableNotifications } from '../lib/pwa';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import Calendar, { dayKey, eventTypeChip } from '../components/Calendar';
import { EmptyState, Skeleton, SkeletonCard } from '../components/Feedback';
import { initials, subjectColor, EVENT_COLORS, eventColor } from '../lib/colors';

const NOTIF_TYPE_LABELS: Record<string, string> = {
  MATERIAL: 'Material',
  EVENT: 'Evento',
  NOTICE: 'Aviso',
  ASSIGNMENT: 'Trabalho',
  GRADE: 'Correção',
  FORUM: 'Fórum',
  INFO: 'Info',
};

/* =========================================================
   COMPONENTE BASE
========================================================= */

const Shell = ({
  title,
  desc,
  children,
  action,
}: {
  title: string;
  desc: string;
  children: any;
  action?: any;
}) => (
  <div>
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-7">
      <div>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>

        <p className="muted mt-2">{desc}</p>
      </div>

      {action}
    </div>

    {children}
  </div>
);

/* =========================================================
   DISCIPLINAS
========================================================= */

export function Subjects() {
  const { user } = useAuth();
  const toast = useToast();

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const loadSubjects = async () => {
    try {
      const response = await api.get('/subjects');
      setItems(response.data);
    } catch (error) {
      console.error('Erro ao carregar disciplinas:', error);
      toast.error('Não foi possível carregar as disciplinas.');
    }
  };

  useEffect(() => {
    let mounted = true;

    const fetchSubjects = async () => {
      try {
        const response = await api.get('/subjects');

        if (mounted) {
          setItems(response.data);
        }
      } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
        if (mounted) {
          toast.error('Não foi possível carregar as disciplinas.');
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchSubjects();

    return () => {
      mounted = false;
    };
  }, [toast]);

  const addSubject = async () => {
    if (!name.trim()) return;

    setSending(true);

    try {
      await api.post('/subjects', {
        name,
        code,
      });

      setName('');
      setCode('');

      await loadSubjects();
      toast.success('Disciplina adicionada.');
    } catch (error) {
      console.error('Erro ao adicionar disciplina:', error);
      toast.error('Não foi possível adicionar a disciplina.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Shell title="Disciplinas" desc="Acesse as turmas, os materiais e os conteúdos de cada disciplina.">
      <div className="grid lg:grid-cols-3 gap-4">
        {loading && Array.from({ length: 3 }).map((_, index) => <SkeletonCard key={index} />)}

        {!loading &&
          items.map((subject) => (
            <Link to={`/disciplinas/${subject.id}`} className="card group block p-5 transition-colors hover:border-violet-400 dark:hover:border-violet-700" key={subject.id}>
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className={`grid size-12 shrink-0 place-items-center rounded-xl text-sm font-bold ${subjectColor(subject.name)}`}>
                  {initials(subject.name)}
                </span>
                <div className="min-w-0 grow">
                  <h3 className="break-words text-lg font-bold">{subject.name}</h3>
                  {subject.professor_name && <p className="muted mt-1 text-sm">Prof. {subject.professor_name}</p>}
                </div>
                <ArrowRight size={18} className="mt-1 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-violet-500" aria-hidden="true" />
              </div>
              {(subject.semester || subject.code) && (
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  {subject.semester && <span className="muted">Semestre {subject.semester}</span>}
                  {subject.code && <span className="chip">{subject.code}</span>}
                </div>
              )}
              <span className="sr-only">Ver detalhes</span>
            </Link>
          ))}

        {!loading && !items.length && (
          <EmptyState
            title="Nenhuma disciplina ainda"
            text={user?.role === 'PROFESSOR' ? 'Crie a primeira disciplina abaixo.' : 'As disciplinas em que você se matricular aparecem aqui.'}
          />
        )}

        {user?.role === 'PROFESSOR' && (
          <div className="card p-5 border-dashed">
            <h3 className="font-bold mb-3">Nova disciplina</h3>

            <input
              className="input mb-2"
              placeholder="Nome da disciplina"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <input
              className="input mb-3"
              placeholder="Código"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />

            <button onClick={addSubject} className="btn-primary w-full" disabled={sending}>
              {sending ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  Adicionando...
                </>
              ) : (
                <>
                  <Plus size={17} />
                  Adicionar
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </Shell>
  );
}
/* =========================================================
   MATERIAIS
========================================================= */

function MaterialVersions({ id, version, canReplace, onPublished }: {
  id: string;
  version: number;
  canReplace: boolean;
  onPublished: () => Promise<void>;
}) {
  const toast = useToast();
  const [versions, setVersions] = useState<Array<{ version: number; file_path: string | null; file_name: string | null; created_at: string }> | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);

  async function loadVersions() {
    try {
      const { data } = await api.get('/materials/' + id + '/versions');
      setVersions(data);
    } catch {
      toast.error('Não foi possível carregar o histórico.');
    }
  }

  async function publishVersion() {
    if (!selectedFile) return;
    if (selectedFile.size > 50 * 1024 * 1024) {
      toast.error('O arquivo deve ter até 50 MB.');
      return;
    }
    setPublishing(true);
    try {
      const data = new FormData();
      data.append('file', selectedFile);
      await api.post('/materials/' + id + '/version', data);
      setSelectedFile(null);
      await Promise.all([loadVersions(), onPublished()]);
      toast.success('Nova versão publicada.');
    } catch {
      toast.error('Não foi possível publicar a nova versão.');
    } finally {
      setPublishing(false);
    }
  }

  if (version <= 1 && !canReplace) return null;

  return (
    <details className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700"
      onToggle={(event) => {
        if (event.currentTarget.open && versions === null) void loadVersions();
      }}>
      <summary className="cursor-pointer font-semibold">Versões do arquivo</summary>
      {versions?.map((entry) => (
        <p key={entry.version} className="mt-2">
          Versão {entry.version}{entry.version === version ? ' · atual' : ''} ·{' '}
          <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleDateString('pt-BR')}</time>
          {entry.file_path && (
            <a className="ml-2 font-semibold text-violet-700 dark:text-violet-300" href={fileUrl(entry.file_path)}
              target="_blank" rel="noreferrer">{entry.file_name || 'Abrir arquivo'}</a>
          )}
        </p>
      ))}
      {canReplace && (
        <div className="mt-3 space-y-2">
          <label className="block">
            Selecionar novo arquivo
            <input type="file" className="input" disabled={publishing}
              onChange={(event) => {
                setSelectedFile(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = '';
              }} />
          </label>
          {selectedFile && (
            <p className="muted break-words">Arquivo selecionado · {selectedFile.name} · {Math.ceil(selectedFile.size / 1024)} KB</p>
          )}
          <button type="button" className="btn-secondary" disabled={!selectedFile || publishing} onClick={publishVersion}>
            {publishing ? 'Publicando…' : 'Publicar nova versão'}
          </button>
        </div>
      )}
    </details>
  );
}

export function Materials() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [tag, setTag] = useState('');

  const [form, setForm] = useState({
    subjectId: '',
    title: '',
    description: '',
    type: 'PDF',
    url: '',
    tags: '',
    dueDate: '',
  });

  const [file, setFile] = useState<File | null>(null);
  const [shareMaterial, setShareMaterial] = useState<any>(null);
  const [shareComment, setShareComment] = useState('');
  const [sharing, setSharing] = useState(false);

  async function remove(id: string, title: string) {
    const ok = await confirm({
      title: `Excluir "${title}"?`,
      text: 'Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });

    if (!ok) return;

    try {
      await api.delete(`/materials/${id}`);
      await load();
      toast.success('Material excluído.');
    } catch (error) {
      console.error('Erro ao excluir material:', error);
      toast.error('Não foi possível excluir o material.');
    }
  }

  async function load() {
    setLoading(true);

    try {
      const response = await api.get('/materials', {
        params: {
          subjectId,
          tag: tag.trim().replace(/^#/, ''),
        },
      });

      setItems(response.data);
    } catch (error) {
      console.error('Erro ao carregar materiais:', error);
      toast.error('Não foi possível carregar os materiais.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    async function loadSubjects() {
      try {
        const response = await api.get('/subjects');

        setSubjects(response.data);

        if (response.data[0]) {
          setForm((current) => ({
            ...current,
            subjectId: current.subjectId || response.data[0].id,
          }));
        }
      } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
      }
    }

    loadSubjects();
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega ao filtrar por disciplina/tag
  }, [subjectId, tag]);

  async function publish() {
    if (!form.subjectId) {
      toast.error('Selecione a disciplina do material.');
      return;
    }

    if (!form.title.trim()) {
      toast.error('Informe o título do material.');
      return;
    }

    setUploadPercent(file ? 0 : null);
    setSending(true);

    try {
      const formData = new FormData();

      formData.append('subjectId', form.subjectId);

      Object.entries(form).forEach(([key, value]) => {
        if (key !== 'subjectId') {
          formData.append(key, value);
        }
      });

      if (file) {
        formData.append('file', file);
      }

      await api.post('/materials', formData, {
        onUploadProgress: ({ progress }) => {
          if (file && progress !== undefined) setUploadPercent(Math.round(progress * 100));
        },
      });

      setForm((current) => ({
        ...current,
        title: '',
        description: '',
        type: 'PDF',
        url: '',
        tags: '',
        dueDate: '',
      }));

      setFile(null);

      await load();
      toast.success('Material publicado.');
    } catch (error) {
      console.error('Erro ao publicar material:', error);
      toast.error('Não foi possível publicar o material.');
    } finally {
      setSending(false);
    }
  }

  async function toggle(material: any) {
    try {
      await api.patch(`/materials/${material.id}/progress`, {
        completed: !material.completed,
      });

      await load();
    } catch (error) {
      console.error('Erro ao atualizar progresso:', error);
      toast.error('Não foi possível atualizar o progresso.');
    }
  }

  async function submitShare() {
    if (!shareMaterial) return;
    setSharing(true);
    try {
      await api.post('/social/posts', {
        content: shareComment.trim(),
        materialId: shareMaterial.id,
      });
      toast.success('Compartilhado na comunidade!');
      setShareMaterial(null);
      setShareComment('');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Não foi possível compartilhar.');
    } finally {
      setSharing(false);
    }
  }

  return (
    <Shell title="Materiais" desc="Encontre e retome os materiais das suas disciplinas.">
      <div className="card mb-5 grid items-end gap-3 p-4 sm:grid-cols-[1fr_1fr_auto]">
        <label className="min-w-0">
          <span className="label">Disciplina</span>
          <select className="input" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
            <option value="">Todas as disciplinas</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>{subject.name}</option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <span className="label">Tag</span>
          <input className="input" placeholder="Ex.: prova ou slides" value={tag} onChange={(event) => setTag(event.target.value)} />
        </label>
        <button
          type="button"
          className="btn-secondary justify-center disabled:opacity-50"
          disabled={!subjectId && !tag}
          onClick={() => { setSubjectId(''); setTag(''); }}
        >
          <X size={15} aria-hidden="true" /> Limpar filtros
        </button>
      </div>

      <div className="grid items-start md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading && Array.from({ length: 3 }).map((_, index) => <SkeletonCard key={index} />)}

        {!loading &&
          items.map((material) => (
            <article className="card flex flex-col gap-3 p-5" key={material.id}>
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" aria-hidden="true">
                  {material.type === 'VIDEO' ? <Video size={20} /> : material.type === 'LINK' ? <Link2 size={20} /> : <FileText size={20} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="muted text-xs">{material.subject_name}</p>
                  <h3 className="mt-1 break-words text-base font-bold">{material.title}</h3>
                </div>
                {material.version > 1 && <span className="chip shrink-0">v{material.version}</span>}
              </div>

              {material.description && <p className="muted line-clamp-3 text-sm">{material.description}</p>}
              <p className="muted text-xs">
                {material.author_name && `Prof. ${material.author_name} · `}
                {new Date(material.created_at).toLocaleDateString('pt-BR')}
              </p>

              <div className="flex flex-wrap gap-1 mt-3">
                {(material.tags || []).map((itemTag: string) => (
                  <span className="chip" key={itemTag}>
                    {itemTag}
                  </span>
                ))}
              </div>

              {material.url && (
                <a
                  className="text-violet-700 dark:text-violet-300 text-sm font-semibold inline-block"
                  href={material.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir link →
                </a>
              )}

              {material.file_path && (
                <a
                  className="text-violet-700 dark:text-violet-300 text-sm font-semibold inline-block"
                  href={fileUrl(material.file_path)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir arquivo →
                </a>
              )}

              <MaterialVersions id={material.id} version={material.version} canReplace={user?.role === 'PROFESSOR' && material.author_id === user.id} onPublished={load} />

              <button
                className="btn-secondary w-full mt-4 !py-2 text-xs"
                onClick={() => {
                  setShareMaterial(material);
                  setShareComment('');
                }}
              >
                <Share2 size={14} /> Compartilhar na comunidade
              </button>

              {(user?.role === 'PROFESSOR' || user?.is_admin) && (
                <button
                  className="btn-danger w-full mt-2 !py-2 text-xs"
                  onClick={() => remove(material.id, material.title)}
                >
                  <Trash2 size={14} /> Excluir material
                </button>
              )}

              {user?.role === 'ALUNO' && (
                <button
                  className={`w-full mt-2 ${material.completed ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => toggle(material)}
                >
                  {material.completed ? (
                    <>
                      <Check size={16} />
                      Concluído
                    </>
                  ) : (
                    <>Marcar como concluído</>
                  )}
                </button>
              )}
            </article>
          ))}

        {!loading && !items.length && (
          <EmptyState
            icon={FileText}
            title="Nenhum material encontrado"
            text="Publique o primeiro material ou ajuste os filtros."
          />
        )}

        {user?.role === 'PROFESSOR' && (
          <div className="card p-5 border-dashed md:col-span-2 lg:col-span-1">
            <h3 className="font-bold mb-3">Publicar material</h3>

            <select
              className="input mb-2"
              value={form.subjectId}
              onChange={(e) =>
                setForm({
                  ...form,
                  subjectId: e.target.value,
                })
              }
            >
              <option value="">Selecione a disciplina</option>

              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>

            <input
              className="input mb-2"
              placeholder="Título"
              value={form.title}
              onChange={(e) =>
                setForm({
                  ...form,
                  title: e.target.value,
                })
              }
            />

            <textarea
              className="input mb-2"
              placeholder="Descrição"
              value={form.description}
              onChange={(e) =>
                setForm({
                  ...form,
                  description: e.target.value,
                })
              }
            />

            <select
              className="input mb-2"
              value={form.type}
              onChange={(e) => {
                const next = e.target.value;
                setForm({
                  ...form,
                  type: next,
                  dueDate: next === 'EXERCICIO' || next === 'PROVA' ? form.dueDate : '',
                });
              }}
            >
              {['PDF', 'VIDEO', 'LINK', 'EXERCICIO', 'PROVA'].map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            {(form.type === 'EXERCICIO' || form.type === 'PROVA') && (
              <input
                type="datetime-local"
                className="input mb-2"
                placeholder="Data de entrega"
                value={form.dueDate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    dueDate: e.target.value,
                  })
                }
              />
            )}

            <input
              className="input mb-2"
              placeholder="URL (opcional)"
              value={form.url}
              onChange={(e) =>
                setForm({
                  ...form,
                  url: e.target.value,
                })
              }
            />

            <input
              className="input mb-2"
              placeholder="Tags separadas por vírgula"
              value={form.tags}
              onChange={(e) =>
                setForm({
                  ...form,
                  tags: e.target.value,
                })
              }
            />

            <input
              type="file"
              className="input mb-3"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />

            <button className="btn-primary w-full" onClick={publish} disabled={sending}>
              {sending ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
{uploadPercent === null || uploadPercent >= 100 ? 'Publicando…' : 'Enviando arquivo… ' + uploadPercent + '%'}
                </>
              ) : (
                <>
                  <Upload size={16} />
                  Publicar
                </>
              )}
            </button>

            <p className="text-xs text-slate-400 mt-2">Máximo: 50 MB.</p>
          </div>
        )}
      </div>

      {shareMaterial && (
        <div
          className="backdrop-in fixed inset-0 z-[80] bg-slate-950/30 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShareMaterial(null)}
        >
          <div
            className="pop-in w-full max-w-md bg-white dark:bg-[#14141a] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h4 className="font-bold">Compartilhar na comunidade</h4>
              <button
                onClick={() => setShareMaterial(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-400 font-semibold uppercase tracking-wide mb-1">
                Material
              </p>
              <p className="text-sm font-semibold truncate mb-3">{shareMaterial.title}</p>
              <label className="label">Comentário (opcional)</label>
              <textarea
                className="input resize-none mb-3"
                rows={3}
                maxLength={500}
                placeholder="Ex.: esse material me ajudou muito na prova!"
                value={shareComment}
                onChange={(e) => setShareComment(e.target.value)}
              />
              <button onClick={submitShare} disabled={sharing} className="btn-primary w-full">
                {sharing ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Compartilhando...
                  </>
                ) : (
                  <>
                    <Share2 size={16} /> Compartilhar
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}

/* =========================================================
   NOTAS
========================================================= */

export function Notes() {
  const userId = useAuth().user?.id;
  const toast = useToast();
  const [subjects, setSubjects] = useState<any[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [snapshot, setSnapshot] = useState<{ key: string; content: string; updatedAt: string | null } | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const draftKey = userId && subjectId ? 'classhub_note_' + userId + '_' + subjectId : null;

  useEffect(() => {
    api.get('/subjects').then(({ data }) => {
      setSubjects(data);
      setSubjectId(data[0]?.id ?? '');
    }).catch(() => toast.error('Não foi possível carregar as disciplinas.'));
  }, [toast]);

  useEffect(() => {
    if (!draftKey) return;
    let active = true;
    let local: string | null = null;
    try { local = localStorage.getItem(draftKey); } catch {}
    setContent(local ?? '');
    setConflict(false);
    setSaved('Carregando…');
    api.get('/notes/' + subjectId).then(({ data }) => {
      if (!active) return;
      const serverContent = data.content ?? '';
      setSnapshot({ key: draftKey, content: serverContent, updatedAt: data.updated_at ?? null });
      setContent(local ?? serverContent);
      setConflict(local !== null && local !== serverContent);
      setSaved(local !== null && local !== serverContent ? 'Versões diferentes' : 'Sincronizado');
      setLoadedKey(draftKey);
    }).catch(() => {
      if (!active) return;
      setSnapshot(null);
      setSaved('Sem conexão com o servidor');
      setLoadedKey(draftKey);
    });
    return () => { active = false; };
  }, [subjectId, draftKey]);

  useEffect(() => {
    if (!draftKey || loadedKey !== draftKey) return;
    try { localStorage.setItem(draftKey, content); } catch {}
    if (conflict || snapshot?.key !== draftKey || snapshot.content === content) return;

    let active = true;
    const timer = setTimeout(async () => {
      setSaved('Salvando…');
      try {
        const { data } = await api.put('/notes/' + subjectId, { content, baseUpdatedAt: snapshot.updatedAt });
        if (!active) return;
        setSnapshot({ key: draftKey, content: data.content, updatedAt: data.updated_at });
        setSaved('Sincronizado');
      } catch (error: any) {
        if (!active) return;
        if (error.response?.status === 409) {
          const data = error.response.data;
          setSnapshot({ key: draftKey, content: data.content, updatedAt: data.updated_at ?? null });
          setConflict(true);
          setSaved('Versões diferentes');
        } else {
          setSaved('Salvo neste aparelho');
        }
      }
    }, 800);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [content, subjectId, loadedKey, draftKey, snapshot, conflict]);

  const disciplineName = subjects.find((subject) => subject.id === subjectId)?.name ?? 'Bloco de notas';
  const canDownload = Boolean(draftKey && snapshot?.key === draftKey && snapshot?.content === content && !conflict);

  async function exportNotes() {
    try {
      await downloadFile('/notes/' + subjectId + '/pdf', 'classhub-anotacoes.pdf');
    } catch {
      toast.error('Não foi possível exportar as anotações.');
    }
  }

  function printNotes() {
    const windowPrint = window.open('', '_blank');

    if (!windowPrint) return;

    windowPrint.document.write(`
      <html>
        <head>
          <title>ClassHub - Notas</title>
        </head>

        <body style="font-family:Arial;padding:40px">
                    <h1>ClassHub — Bloco de notas</h1>
          <h2>${disciplineName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</h2>
          <p>${new Date().toLocaleDateString('pt-BR')}</p>
          <p>
            ${content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}
          </p>

          <script>
            window.print();
          </script>
        </body>
      </html>
    `);

    windowPrint.document.close();
  }

  return (
    <Shell
      title="Bloco de notas"
      desc="Notas pessoais por disciplina com salvamento automático local e na nuvem."
    >
      <div className="card p-5">
        <select
          className="input mb-4"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
        >
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </select>

        <textarea
          className="input min-h-[480px]"
          disabled={!draftKey || loadedKey !== draftKey}
          aria-label="Anotações da disciplina"
          placeholder="Digite suas anotações..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />

        <div className="flex flex-wrap justify-between items-center mt-4 gap-2">
                    <span className="muted text-xs" role="status">{saved}</span>
          {conflict && snapshot?.key === draftKey && (
            <div className="w-full space-y-2 rounded-xl border p-3">
              <p className="text-sm font-semibold">Escolha qual versão manter</p>
              <details className="text-sm">
                <summary>Ver anotação do servidor</summary>
                <p className="whitespace-pre-wrap">{snapshot?.content}</p>
              </details>
              <button type="button" className="btn-secondary mr-2" onClick={() => {
                setContent(snapshot?.content ?? '');
                setConflict(false);
                setSaved('Sincronizado');
              }}>Usar versão do servidor</button>
              <button type="button" className="btn-secondary" onClick={() => setConflict(false)}>Manter versão deste aparelho</button>
            </div>
          )}

                    <button type="button" className="btn-secondary" onClick={printNotes} disabled={!draftKey || loadedKey !== draftKey}>
            Imprimir
          </button>
          <button type="button" className="btn-secondary" onClick={exportNotes} disabled={!canDownload}
            title={canDownload ? undefined : 'Sincronize a nota antes de exportar'}>
            <Download size={16} />
            Exportar PDF
          </button>
        </div>
      </div>
    </Shell>
  );
}

/* =========================================================
   AGENDA
========================================================= */

export function Agenda() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => dayKey(new Date()));
  const [showCalendar, setShowCalendar] = useState(false);
  const [agendaSubject, setAgendaSubject] = useState('');
  const [agendaType, setAgendaType] = useState('');

  const [form, setForm] = useState({
    subjectId: '',
    title: '',
    description: '',
    eventDate: '',
    type: 'PROVA',
    color: '#2563eb',
    visibility: 'ALL',
    targetIds: [] as string[],
  });

  async function load() {
    try {
      const response = await api.get('/events');
      setItems(response.data);
    } catch (error) {
      console.error('Erro ao carregar eventos:', error);
      toast.error('Não foi possível carregar os eventos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    async function initialize() {
      await load();

      try {
        const response = await api.get('/subjects');

        setSubjects(response.data);

        if (response.data[0]) {
          setForm((current) => ({
            ...current,
            subjectId: response.data[0].id,
          }));
        }
      } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
      }


    }

    initialize();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega uma vez ao montar
  }, []);

  useEffect(() => {
    if (user?.role !== 'PROFESSOR' || !form.subjectId) return;
    let active = true;
    api.get(`/subjects/${form.subjectId}/enrollments`).then(({ data }) => {
      if (active) setStudents(data);
    }).catch(() => { if (active) setStudents([]); });
    return () => { active = false; };
  }, [user?.role, form.subjectId]);

  async function add() {
    if (!form.title.trim()) {
      toast.error('Informe o título do evento.');
      return;
    }

    if (!form.eventDate) {
      toast.error('Informe a data do evento.');
      return;
    }

    if (user?.role === 'PROFESSOR' && form.visibility === 'SELECTED' && !form.targetIds.length) {
      toast.error('Selecione pelo menos um aluno.');
      return;
    }

    setSending(true);

    try {
      await api.post('/events', { ...form, eventDate: new Date(form.eventDate).toISOString() });

      setForm((current) => ({
        ...current,
        title: '',
        description: '',
        eventDate: '',
        targetIds: [],
      }));

      await load();
      toast.success('Evento adicionado.');
    } catch (error) {
      console.error('Erro ao adicionar evento:', error);
      toast.error('Não foi possível adicionar o evento.');
    } finally {
      setSending(false);
    }
  }

  const visibleEvents = items.filter((event) =>
    (!agendaSubject || event.subject_id === agendaSubject) && (!agendaType || event.type === agendaType)
  );
  const dayEvents = visibleEvents.filter((event) => dayKey(new Date(event.event_date)) === selectedDate);

  function moveDay(offset: number) {
    const date = new Date(selectedDate + 'T12:00:00');
    date.setDate(date.getDate() + offset);
    setSelectedDate(dayKey(date));
  }

  async function remove(id: string, title: string) {
    const ok = await confirm({
      title: `Excluir "${title}"?`,
      text: 'A marcação será removida da agenda.',
      confirmLabel: 'Excluir',
      danger: true,
    });

    if (!ok) return;

    try {
      await api.delete(`/events/${id}`);
      await load();
      toast.success('Marcação excluída.');
    } catch (error: any) {
      console.error('Erro ao excluir evento:', error);
      toast.error(error.response?.data?.message || 'Não foi possível excluir a marcação.');
    }
  }

  return (
    <Shell
      title="Agenda acadêmica"
      desc="Provas, prazos e eventos. Marcações de alunos são individuais; professores escolhem os destinatários."
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex min-w-32 flex-1 flex-col gap-1 text-sm">
          Disciplina
          <select className="input" value={agendaSubject} onChange={(event) => setAgendaSubject(event.target.value)}>
            <option value="">Todas as disciplinas</option>
            {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="flex min-w-32 flex-1 flex-col gap-1 text-sm">
          Tipo de evento
          <select className="input" value={agendaType} onChange={(event) => setAgendaType(event.target.value)}>
            <option value="">Todos os tipos</option>
            {Array.from(new Set<string>(items.map((event) => event.type))).map((type) =>
              <option key={type} value={type}>{type}</option>
            )}
          </select>
        </label>
        <button type="button" className="btn-secondary lg:hidden" aria-expanded={showCalendar}
          aria-controls="agenda-month" onClick={() => setShowCalendar(!showCalendar)}>
          {showCalendar ? 'Ocultar calendário' : 'Calendário mensal'}
        </button>
      </div>
      <div className="grid lg:grid-cols-3 gap-4 items-start">
        <div id="agenda-month" className={showCalendar ? 'lg:col-span-2 card p-5' : 'hidden lg:block lg:col-span-2 card p-5'}>
          {loading ? (
            <Skeleton className="h-80 w-full" />
          ) : (
            <Calendar events={visibleEvents} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
          )}
        </div>

        <div className="card p-5">
          <div className="mb-4 flex flex-wrap gap-2 lg:hidden" role="group" aria-label="Navegar entre dias">
            <button type="button" className="btn-secondary" onClick={() => moveDay(-1)}>Dia anterior</button>
            <button type="button" className="btn-secondary" onClick={() => moveDay(1)}>Próximo dia</button>
          </div>
          <h3 className="font-bold mb-4 capitalize">
            {new Date(selectedDate + 'T00:00:00').toLocaleDateString('pt-BR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </h3>

          <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
            {loading &&
              Array.from({ length: 2 }).map((_, index) => (
                <Skeleton key={index} className="h-24 w-full" />
              ))}

            {!loading &&
              dayEvents.map((event) => (
                <div
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4"
                  key={event.id}
                  style={{
                    borderLeft: `4px solid ${eventColor(event)}`,
                  }}
                >
                  <span className={`chip ${eventTypeChip(event.type)}`}>
                    {event.type} • {event.subject_name || 'Geral'}
                  </span>

                  <h4 className="font-bold mt-2">{event.title}</h4>

                  <p className="text-xs text-slate-500 mt-0.5">
                    por {event.author_name || 'Usuário'}
                  </p>

                  {event.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-3">{event.description}</p>
                  )}

                  <p className="text-xs text-slate-400 mt-2">
                    {new Date(event.event_date).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>

                  {event.source_assignment_id && (
                    <Link className="btn-secondary mt-3" to={'/trabalhos#trabalho-' + event.source_assignment_id}>Abrir trabalho</Link>
                  )}
                  {event.source_material_id && event.subject_id && (
                    <Link className="btn-secondary mt-3" to={'/disciplinas/' + event.subject_id + '#material-' + event.source_material_id}>
                      Abrir material
                    </Link>
                  )}
                  {(event.author_id === user?.id || user?.is_admin) && (
                    <button
                      className="btn-danger w-full mt-3 !py-1.5 text-xs"
                      onClick={() => remove(event.id, event.title)}
                    >
                      <Trash2 size={13} /> Excluir
                    </button>
                  )}
                </div>
              ))}

            {!loading && !dayEvents.length && (
              <EmptyState
                icon={CalendarPlus}
                title="Nenhum evento neste dia"
                text="Selecione outro dia ou agende algo novo."
              />
            )}
          </div>
        </div>
      </div>

      <div className="card p-5 mt-5">
        <h3 className="font-bold mb-3">
          {user?.role === 'PROFESSOR' ? 'Novo evento' : 'Nova marcação'}
        </h3>

        <div className="grid md:grid-cols-2 gap-2">
          <select
            className="input"
            value={form.subjectId}
            onChange={(e) =>
              setForm({
                ...form,
                subjectId: e.target.value,
                targetIds: [],
              })
            }
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>

          <select
            className="input"
            value={form.type}
            onChange={(e) =>
              setForm({
                ...form,
                type: e.target.value,
              })
            }
          >
            {['PROVA', 'TRABALHO', 'AULA', 'OUTRO'].map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>

          <input
            className="input"
            placeholder="Título"
            value={form.title}
            onChange={(e) =>
              setForm({
                ...form,
                title: e.target.value,
              })
            }
          />

          <input
            type="datetime-local"
            className="input"
            value={form.eventDate}
            onChange={(e) =>
              setForm({
                ...form,
                eventDate: e.target.value,
              })
            }
          />
        </div>
        <textarea
          className="input mt-2"
          placeholder="Descrição"
          value={form.description}
          onChange={(e) =>
            setForm({
              ...form,
              description: e.target.value,
            })
          }
        />

        {user?.role === 'PROFESSOR' ? (
          <select
            className="input mt-2"
            value={form.visibility}
            onChange={(e) =>
              setForm({
                ...form,
                visibility: e.target.value,
              })
            }
          >
            <option value="ALL">Marcar para toda a turma</option>

            <option value="SELECTED">Marcar para alunos selecionados</option>

            <option value="PRIVATE">Marcar individual (só para mim)</option>
          </select>
        ) : (
          <p className="text-xs text-slate-400 mt-2">
            Sua marcação é individual: só você a vê na agenda.
          </p>
        )}

        {user?.role === 'PROFESSOR' && form.visibility === 'SELECTED' && (
          <div className="mt-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3 max-h-44 overflow-y-auto">
            <p className="text-xs font-semibold text-slate-500 mb-2">Alunos destinatários</p>

            {students.map((student) => (
              <label key={student.id} className="flex items-center gap-2 text-sm py-1">
                <input
                  type="checkbox"
                  checked={form.targetIds.includes(student.id)}
                  onChange={(e) =>
                    setForm((current) => ({
                      ...current,
                      targetIds: e.target.checked
                        ? [...current.targetIds, student.id]
                        : current.targetIds.filter((x: string) => x !== student.id),
                    }))
                  }
                />

                {student.name}
              </label>
            ))}

            {!students.length && <p className="muted text-xs">Nenhum aluno cadastrado.</p>}
          </div>
        )}

        <div className="flex items-center gap-2 mt-3 flex-wrap">
          <span className="text-sm font-medium text-slate-700">Cor da marcação:</span>

          {EVENT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setForm({ ...form, color })}
              className={`w-7 h-7 rounded-full transition ${
                form.color === color
                  ? 'ring-2 ring-offset-2 ring-violet-600 scale-110'
                  : 'hover:scale-110'
              }`}
              style={{ background: color }}
              title={color}
            />
          ))}
        </div>

        <button className="btn-primary mt-4" onClick={add} disabled={sending}>
          {sending ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Adicionando...
            </>
          ) : (
            <>
              <CalendarPlus size={16} />
              Adicionar evento
            </>
          )}
        </button>
      </div>
    </Shell>
  );
}

/* =========================================================
   TRABALHOS
========================================================= */

function SubmissionHistory({ submissionId, version }: { submissionId: string; version: number }) {
  const [history, setHistory] = useState<Array<{version: number; file_name: string; file_path: string | null; score: string | null}>>([]);
  const toast = useToast();

  if (version <= 1) return null;

  return (
    <details className="mt-2 text-sm" onToggle={(event) => {
      if (!event.currentTarget.open) return;
      api.get(`/assignments/submissions/${submissionId}/history`)
        .then(({ data }) => setHistory(data))
        .catch(() => toast.error('Não foi possível carregar as versões anteriores.'));
    }}>
      <summary className="cursor-pointer font-medium text-violet-600">Versões anteriores</summary>
      <ul className="mt-2 space-y-1">
        {history.map((entry) => (
          <li key={entry.version}>
            Versão {entry.version} · {entry.file_path ? (
              <a className="underline" href={fileUrl(entry.file_path)} download>{entry.file_name}</a>
            ) : entry.file_name}
            {entry.score !== null ? ` · Nota ${entry.score}` : ' · Sem nota'}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Assignments() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploads, setUploads] = useState<Record<string, number>>({});
  const [subjects, setSubjects] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const statusFilter = params.get('situacao') ?? '';

  useEffect(() => {
    if (loading || !hash.startsWith('#trabalho-')) return;
    const target = document.getElementById(hash.slice(1));
    target?.scrollIntoView({ block: 'center' });
    target?.focus({ preventScroll: true });
  }, [hash, items, loading, statusFilter]);
  const [subs, setSubs] = useState<any[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState(false);
  const [savingGrade, setSavingGrade] = useState(false);
  const [mobileReview, setMobileReview] = useState(false);
  const queueRequest = useRef(0);
  const [grading, setGrading] = useState<any>(null);
  const [gradeForm, setGradeForm] = useState({
    score: '',
    feedback: '',
  });

  const [form, setForm] = useState({
    subjectId: '',
    title: '',
    description: '',
    dueDate: '',
    maxScore: '10',
  });

  async function load() {
    try {
      const response = await api.get('/assignments');
      setItems(response.data);
    } catch (error) {
      console.error('Erro ao carregar trabalhos:', error);
      toast.error('Não foi possível carregar os trabalhos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    async function initialize() {
      await load();

      try {
        const response = await api.get('/subjects');

        setSubjects(response.data);

        if (response.data[0]) {
          setForm((current) => ({
            ...current,
            subjectId: response.data[0].id,
          }));
        }
      } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
      }
    }

    initialize();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega uma vez ao montar
  }, []);

  async function submit(id: string, file: File) {
    if (file.size > 50 * 1024 * 1024) {
      toast.error('O arquivo deve ter até 50 MB.');
      return;
    }
    setUploads((current) => ({ ...current, [id]: 0 }));
    const formData = new FormData();

    formData.append('file', file);

    try {
      await api.post(`/assignments/${id}/submit`, formData, {
        onUploadProgress: ({ progress }) => {
          if (progress !== undefined) setUploads((current) => ({ ...current, [id]: Math.round(progress * 100) }));
        },
      });

      toast.success('Trabalho enviado com sucesso.');

      await load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Erro ao enviar');
    } finally {
      setUploads(({ [id]: _completed, ...remaining }) => remaining);
    }
  }

  async function create() {
    if (!form.title.trim() || !form.dueDate) {
      toast.error('Preencha título e data de entrega.');
      return;
    }

    setSending(true);

    try {
      await api.post('/assignments', form);

      setForm((current) => ({
        ...current,
        title: '',
        description: '',
        dueDate: '',
      }));

      await load();
      toast.success('Trabalho criado.');
    } catch (error) {
      console.error('Erro ao criar trabalho:', error);
      toast.error('Não foi possível criar o trabalho.');
    } finally {
      setSending(false);
    }
  }

  function grade(submission: any) {
    setGradeForm({ score: submission.score == null ? '' : String(submission.score), feedback: submission.feedback || '' });
    setGrading(submission);
  }

  async function openSubs(assignment: any) {
    const request = ++queueRequest.current;
    setSelected(assignment);
    setSubs([]);
    setGrading(null);
    setMobileReview(false);
    setQueueLoading(true);
    setQueueError(false);
    try {
      const { data } = await api.get('/assignments/' + assignment.id + '/submissions');
      if (request !== queueRequest.current) return;
      const queue = [...data].sort((left, right) => Number(left.score != null) - Number(right.score != null));
      setSubs(queue);
      if (queue[0]) grade(queue[0]);
    } catch {
      if (request === queueRequest.current) setQueueError(true);
    } finally {
      if (request === queueRequest.current) setQueueLoading(false);
    }
  }

  function closeQueue() {
    queueRequest.current++;
    setSelected(null);
    setGrading(null);
  }

  async function submitGrade(event: React.FormEvent) {
    event.preventDefault();
    if (!grading || !selected || savingGrade) return;
    const score = Number(gradeForm.score);
    if (!gradeForm.score.trim() || !Number.isFinite(score) || score < 0 || score > Number(selected.max_score)) {
      toast.error('Informe uma nota entre zero e ' + selected.max_score + '.');
      return;
    }
    setSavingGrade(true);
    try {
      const { data } = await api.patch('/assignments/submissions/' + grading.id, {
        score, version: grading.version, feedback: gradeForm.feedback,
      });
      const saved = { ...grading, ...data };
      setSubs((current) => current.map((submission) => submission.id === saved.id ? saved : submission));
      const next = subs.find((submission) => submission.id !== saved.id && submission.score == null);
      grade(next ?? saved);
      if (!next) setMobileReview(false);
      toast.success(next ? 'Correção salva. Próxima entrega aberta.' : 'Correção salva.');
      void load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Não foi possível salvar a correção.');
    } finally {
      setSavingGrade(false);
    }
  }
  async function remove(id: string, title: string) {
    const ok = await confirm({
      title: `Excluir "${title}"?`,
      text: 'Entregas e o evento da agenda também serão removidos.',
      confirmLabel: 'Excluir',
      danger: true,
    });

    if (!ok) return;

    try {
      await api.delete(`/assignments/${id}`);

      if (selected?.id === id) {
        setSelected(null);
      }

      await load();
      toast.success('Trabalho excluído.');
    } catch (error) {
      console.error('Erro ao excluir trabalho:', error);
      toast.error('Não foi possível excluir o trabalho.');
    }
  }

  const assignments = items.map((assignment) => {
    const due = new Date(assignment.due_date);
    const late = !assignment.submission_id && due.getTime() < Date.now();
    const status = assignment.score != null ? 'Corrigido' : assignment.submission_id ? 'Enviado' : late ? 'Atrasado' : 'Pendente';
    return { assignment, due, late, status };
  });
  const visibleAssignments = assignments.filter(({ status }) =>
    user?.role !== 'ALUNO' || !statusFilter || status === statusFilter
  );

  if (selected) {
    const pending = subs.filter((submission) => submission.score == null).length;
    const next = subs.some((submission) => submission.id !== grading?.id && submission.score == null);
    return (
      <Shell title="Fila de correção" desc={selected.subject_name + ' · ' + selected.title}
        action={<button type="button" className="btn-secondary" disabled={savingGrade} onClick={closeQueue}>Voltar aos trabalhos</button>}>
        {queueLoading && <SkeletonCard />}
        {queueError && (
          <EmptyState icon={ClipboardCheck} title="Não foi possível carregar as entregas">
            <button type="button" className="btn-secondary" onClick={() => openSubs(selected)}>Tentar novamente</button>
          </EmptyState>
        )}
        {!queueLoading && !queueError && !subs.length && (
          <EmptyState icon={ClipboardCheck} title="Nenhuma entrega recebida" />
        )}
        {subs.length > 0 && (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
            <aside className={(mobileReview ? 'hidden lg:block ' : '') + 'card min-w-0 p-4'}>
              <h3 className="font-bold">Entregas</h3>
              <p className="muted mb-3 text-sm">{pending} aguardando correção · {subs.length - pending} corrigidas</p>
              <ul className="space-y-2">
                {subs.map((submission) => (
                  <li key={submission.id}>
                    <button type="button" aria-pressed={grading?.id === submission.id} disabled={savingGrade}
                      onClick={() => { grade(submission); setMobileReview(true); }}
                      className="w-full rounded-xl border border-slate-200 p-3 text-left hover:border-violet-400 aria-pressed:border-violet-500 aria-pressed:bg-violet-50 dark:border-slate-700 dark:aria-pressed:bg-violet-950/50">
                      <span className="block break-words font-semibold">{submission.student_name}</span>
                      <span className="muted text-xs">{submission.score == null ? 'Aguardando correção' : 'Corrigida · ' + submission.score + '/' + selected.max_score}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            {grading && (
              <form onSubmit={submitGrade} className={(mobileReview ? '' : 'hidden lg:block ') + 'card min-w-0 space-y-4 p-4 sm:p-6'}>
                <button type="button" className="btn-secondary lg:hidden" disabled={savingGrade} onClick={() => setMobileReview(false)}>Voltar às entregas</button>
                <div>
                  <h3 className="break-words text-xl font-bold">{grading.student_name}</h3>
                  <p className="muted mt-1 text-sm">Versão {grading.version ?? 1} · {new Date(grading.submitted_at).toLocaleString('pt-BR')}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                  <p className="break-words text-sm font-semibold">{grading.file_name || 'Sem arquivo anexado'}</p>
                  {grading.file_path && (
                    <a className="btn-secondary mt-2" href={fileUrl(grading.file_path)} target="_blank" rel="noreferrer">Abrir arquivo</a>
                  )}
                  <SubmissionHistory key={grading.id} submissionId={grading.id} version={grading.version} />
                </div>
                <label className="block max-w-48 text-sm font-semibold">Nota (até {selected.max_score})
                  <input className="input mt-1" type="number" min="0" max={selected.max_score} step="any" required
                    disabled={savingGrade} value={gradeForm.score}
                    onChange={(event) => setGradeForm({ ...gradeForm, score: event.target.value })} />
                </label>
                <label className="block text-sm font-semibold">Feedback
                  <textarea className="input mt-1" rows={5} disabled={savingGrade} value={gradeForm.feedback}
                    onChange={(event) => setGradeForm({ ...gradeForm, feedback: event.target.value })} />
                </label>
                <div className="sticky bottom-0 border-t border-slate-200 bg-white py-3 dark:border-slate-700 dark:bg-slate-900">
                  <button type="submit" disabled={savingGrade} className="btn-primary w-full sm:w-auto">
                    {savingGrade ? 'Salvando…' : next ? 'Salvar e ir para a próxima' : 'Salvar correção'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Shell>
    );
  }

  return (
    <Shell title="Trabalhos" desc="Entregas, correções, notas e feedback.">
      {user?.role === 'ALUNO' && (
        <label className="mb-4 block max-w-xs text-sm">
          Situação da entrega
          <select className="input" value={statusFilter} onChange={(event) => setParams(event.target.value ? { situacao: event.target.value } : {})}>
            <option value="">Todos os trabalhos</option>
            <option value="Pendente">Pendentes</option>
            <option value="Atrasado">Atrasados</option>
            <option value="Enviado">Enviados</option>
            <option value="Corrigido">Corrigidos</option>
          </select>
        </label>
      )}
      {!loading && statusFilter && items.length > 0 && !visibleAssignments.length && (
        <EmptyState icon={ClipboardCheck} title="Nenhum trabalho neste filtro" text="Selecione outra situação para ver mais trabalhos." />
      )}
      <div className="grid md:grid-cols-2 gap-4">
        {loading && Array.from({ length: 2 }).map((_, index) => <SkeletonCard key={index} />)}

        {!loading &&
          visibleAssignments.map(({ assignment, due, late, status }) => {
            const statusTone = assignment.submission_id
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              : late ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300';
            return (
            <div className="card p-5 focus:outline focus:outline-2 focus:outline-violet-500" key={assignment.id} id={'trabalho-' + assignment.id} tabIndex={-1}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="text-xs font-medium text-violet-700 dark:text-violet-300">{assignment.subject_name}</span>
                {user?.role === 'ALUNO' && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone}`}>{status}</span>}
              </div>

              <h3 className="mt-2 break-words text-lg font-bold tracking-tight">{assignment.title}</h3>

              {assignment.description && <p className="muted mt-2">{assignment.description}</p>}

              <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <CalendarDays size={18} className="shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                <div className="text-sm">
                  <p className="muted text-xs">Prazo de entrega</p>
                  <time dateTime={due.toISOString()} className="font-semibold">
                    {due.toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </div>
              </div>

              {user?.role === 'ALUNO' && (
                <>
                  {assignment.submission_id && (
                    <>
                      <p className="muted mt-1">Versão {assignment.submission_version} · {assignment.file_name}</p>
                      {assignment.submitted_at && <p className="muted text-xs">Recebido em {new Date(assignment.submitted_at).toLocaleString('pt-BR')}</p>}
                      <SubmissionHistory submissionId={assignment.submission_id} version={assignment.submission_version} />
                    </>
                  )}
                  {assignment.score != null && (
                    <p className="text-sm mt-1">
                      <b>Nota:</b> {assignment.score}/{assignment.max_score}
                    </p>
                  )}

                  {assignment.feedback && (
                    <div className="mt-3 rounded-xl bg-violet-50 dark:bg-violet-950/40 p-3 text-sm">
                      {assignment.feedback}
                    </div>
                  )}

                  <p className="muted mt-3 text-xs">Limite de 50 MB por arquivo.</p>
                  {uploads[assignment.id] !== undefined && (
                    <p role="status" className="mt-2 text-sm">
                      {uploads[assignment.id] < 100 ? 'Enviando… ' + uploads[assignment.id] + '%' : 'Registrando entrega…'}
                    </p>
                  )}
                  <label className="btn-primary mt-2 cursor-pointer">
                    <Upload size={16} />
                    {assignment.submission_id ? 'Enviar nova versão' : 'Enviar arquivo'}
                    <input
                      type="file"
                      disabled={uploads[assignment.id] !== undefined}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = '';
                        if (!file) return;
                        if (assignment.submission_id && !(await confirm({
                          title: 'Enviar nova versão?',
                          text: 'O arquivo anterior e sua nota ficam no histórico. A nova versão fica pendente de correção.',
                          confirmLabel: 'Enviar nova versão',
                        }))) return;
                        await submit(assignment.id, file);
                      }}
                    />
                  </label>
                </>
              )}

              {(user?.role === 'PROFESSOR' || user?.is_admin) && (
                <>
                  <button className="btn-secondary mt-4" onClick={() => openSubs(assignment)}>
                    <ClipboardCheck size={16} />
                    Ver entregas
                  </button>

                  <button
                    className="btn-danger mt-4 ml-2"
                    onClick={() => remove(assignment.id, assignment.title)}
                  >
                    <Trash2 size={16} />
                    Excluir
                  </button>
                </>
              )}
            </div>
            );
          })}

        {!loading && !items.length && (
          <EmptyState
            icon={ClipboardCheck}
            title="Nenhum trabalho"
            text="Não há entregas pendentes no momento."
          />
        )}
      </div>

      {user?.role === 'PROFESSOR' && (
        <div className="card p-5 mt-5">
          <h3 className="font-bold mb-3">Criar trabalho</h3>

          <div className="grid md:grid-cols-2 gap-2">
            <select
              className="input"
              value={form.subjectId}
              onChange={(e) =>
                setForm({
                  ...form,
                  subjectId: e.target.value,
                })
              }
            >
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>

            <input
              className="input"
              placeholder="Título"
              value={form.title}
              onChange={(e) =>
                setForm({
                  ...form,
                  title: e.target.value,
                })
              }
            />

            <input
              type="datetime-local"
              className="input"
              value={form.dueDate}
              onChange={(e) =>
                setForm({
                  ...form,
                  dueDate: e.target.value,
                })
              }
            />

            <input
              className="input"
              placeholder="Nota máxima"
              value={form.maxScore}
              onChange={(e) =>
                setForm({
                  ...form,
                  maxScore: e.target.value,
                })
              }
            />
          </div>

          <textarea
            className="input mt-2"
            placeholder="Descrição"
            value={form.description}
            onChange={(e) =>
              setForm({
                ...form,
                description: e.target.value,
              })
            }
          />

          <button className="btn-primary mt-3" onClick={create} disabled={sending}>
            {sending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Criando...
              </>
            ) : (
              <>
                <Plus size={16} />
                Criar trabalho
              </>
            )}
          </button>
        </div>
      )}

    </Shell>
  );
}

/* =========================================================
   SALAS DE ESTUDO
========================================================= */

export function Rooms() {
  const toast = useToast();
  const [rooms, setRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [content, setContent] = useState('');

  const [form, setForm] = useState({
    subjectId: '',
    name: '',
    description: '',
  });

  async function load() {
    try {
      const response = await api.get('/rooms');
      setRooms(response.data);
    } catch (error) {
      console.error('Erro ao carregar salas:', error);
      toast.error('Não foi possível carregar as salas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    async function initialize() {
      await load();

      try {
        const response = await api.get('/subjects');

        setSubjects(response.data);

        if (response.data[0]) {
          setForm((current) => ({
            ...current,
            subjectId: response.data[0].id,
          }));
        }
      } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
      }
    }

    initialize();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega uma vez ao montar
  }, []);

  async function open(room: any) {
    try {
      setSelected(room);

      const response = await api.get(`/rooms/${room.id}/posts`);

      setPosts(response.data);
    } catch (error) {
      console.error('Erro ao abrir sala:', error);
      toast.error('Não foi possível abrir a sala.');
    }
  }

  async function create() {
    if (!form.name.trim()) {
      toast.error('Informe o nome da sala.');
      return;
    }

    if (!form.subjectId) {
      toast.error('Selecione uma disciplina (crie uma disciplina primeiro).');
      return;
    }

    setSending(true);

    try {
      await api.post('/rooms', form);

      setForm({
        ...form,
        name: '',
        description: '',
      });

      await load();
      toast.success('Sala criada.');
    } catch (error) {
      console.error('Erro ao criar sala:', error);
      toast.error('Não foi possível criar a sala.');
    } finally {
      setSending(false);
    }
  }

  async function post() {
    if (!content.trim() || !selected) {
      return;
    }

    try {
      await api.post(`/rooms/${selected.id}/posts`, { content });

      setContent('');

      await open(selected);
    } catch (error) {
      console.error('Erro ao publicar:', error);
      toast.error('Não foi possível publicar.');
    }
  }

  return (
    <Shell
      title="Salas de estudo"
      desc="Espaços colaborativos para trocar anotações e links úteis."
    >
      <div className="grid lg:grid-cols-3 gap-4">
        {loading && Array.from({ length: 3 }).map((_, index) => <SkeletonCard key={index} />)}

        {!loading &&
          rooms.map((room) => (
            <button
              onClick={() => open(room)}
              className="card p-5 text-left hover:border-violet-400"
              key={room.id}
            >
              <span className="chip">{room.subject_name}</span>

              <h3 className="font-bold mt-3">{room.name}</h3>

              <p className="muted mt-1">{room.description}</p>

              <p className="text-xs text-slate-400 mt-3">{room.post_count} publicações</p>
            </button>
          ))}

        <div className="card p-5 border-dashed">
          <h3 className="font-bold mb-3">Nova sala</h3>

          <select
            className="input mb-2"
            value={form.subjectId}
            onChange={(e) =>
              setForm({
                ...form,
                subjectId: e.target.value,
              })
            }
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>

          <input
            className="input mb-2"
            placeholder="Nome"
            value={form.name}
            onChange={(e) =>
              setForm({
                ...form,
                name: e.target.value,
              })
            }
          />

          <textarea
            className="input mt-2"
            placeholder="Descrição"
            value={form.description}
            onChange={(e) =>
              setForm({
                ...form,
                description: e.target.value,
              })
            }
          />

          <button className="btn-primary w-full" onClick={create} disabled={sending}>
            {sending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Criando...
              </>
            ) : (
              <>
                <Plus size={16} />
                Criar sala
              </>
            )}
          </button>
        </div>
      </div>

      {selected && (
        <div className="card p-5 mt-5">
          <div className="flex justify-between">
            <div>
              <h3 className="font-bold text-xl">{selected.name}</h3>

              <p className="muted">{selected.description}</p>
            </div>

            <button className="btn-secondary" onClick={() => setSelected(null)}>
              Fechar
            </button>
          </div>

          <div className="mt-5 space-y-3">
            {posts.map((post) => (
              <div className="rounded-xl bg-slate-50 p-4" key={post.id}>
                <b className="text-sm">{post.author_name}</b>

                <p className="mt-1">{post.content}</p>

                <p className="text-xs text-slate-400 mt-1">
                  {new Date(post.created_at).toLocaleString('pt-BR')}
                </p>
              </div>
            ))}
          </div>

          <div className="flex gap-2 mt-4">
            <input
              className="input"
              placeholder="Compartilhe algo..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />

            <button className="btn-primary" onClick={post}>
              <Send size={16} />
            </button>
          </div>
        </div>
      )}
    </Shell>
  );
}

/* =========================================================
   NOTIFICAÇÕES
========================================================= */

export function Notifications() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [browserOn, setBrowserOn] = useState(
    () => 'Notification' in window && Notification.permission === 'granted'
  );
  const [filter, setFilter] = useState<'unread' | 'read'>('unread');
  const itemsRef = useRef<any[]>([]);
  const unreadCount = items.filter((item) => !item.read_at).length;
  const visibleItems = items.filter((item) => Boolean(item.read_at) === (filter === 'read'));
  const browserStatus = !('Notification' in window)
    ? 'Indisponíveis neste navegador'
    : Notification.permission === 'denied' ? 'Bloqueadas pelo navegador'
    : browserOn ? 'Ativadas neste navegador' : 'Desativadas neste navegador';

  function shownStorageKey() {
    return `classhub_shown_notifs_${user?.id || 'anon'}`;
  }

  function readShownIds() {
    try {
      const raw = localStorage.getItem(shownStorageKey());

      const parsed = raw ? JSON.parse(raw) : [];

      return Array.isArray(parsed) ? new Set<string>(parsed) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  }

  function persistShownIds(ids: Set<string>) {
    try {
      localStorage.setItem(shownStorageKey(), JSON.stringify(Array.from(ids).slice(-200)));
    } catch {}
  }

  async function load() {
    try {
      const response = await api.get('/notifications');

      const oldIds = new Set(itemsRef.current.map((item: any) => item.id));

      if (browserOn && 'Notification' in window && Notification.permission === 'granted') {
        const shownIds = readShownIds();

        const fresh = response.data
          .filter((item: any) => !oldIds.has(item.id) && !item.read_at && !shownIds.has(item.id))
          .slice(0, 3);

        fresh.forEach((notification: any) => {
          shownIds.add(notification.id);

          new Notification(notification.title, {
            body: notification.body,
          });
        });

        if (fresh.length) {
          persistShownIds(shownIds);
        }
      }

      itemsRef.current = response.data;
      setItems(response.data);
    } catch (error) {
      console.error('Erro ao carregar notificações:', error);
      toast.error('Não foi possível carregar as notificações.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();

    const timer = setInterval(load, 10000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- polling controlado por browserOn
  }, [browserOn]);

  async function read(id: string) {
    await api.patch(`/notifications/${id}/read`);

    await load();
  }

  async function all() {
    await api.patch('/notifications/read-all');

    await load();
  }

  async function remove(id: string) {
    try {
      await api.delete(`/notifications/${id}`);

      await load();
      toast.success('Notificação apagada.');
    } catch (error) {
      console.error('Erro ao apagar notificação:', error);
      toast.error('Não foi possível apagar a notificação.');
    }
  }

  async function removeAll() {
    const ok = await confirm({
      title: 'Apagar todas as notificações?',
      text: 'Essa ação não pode ser desfeita.',
      confirmLabel: 'Apagar todas',
      danger: true,
    });

    if (!ok) return;

    try {
      await api.delete('/notifications');

      await load();
      toast.success('Todas as notificações foram apagadas.');
    } catch (error) {
      console.error('Erro ao apagar notificações:', error);
      toast.error('Não foi possível apagar as notificações.');
    }
  }

  async function enable() {
    try {
      await enableNotifications();

      setBrowserOn(true);

      toast.success('Notificações do navegador ativadas.');
    } catch (error: any) {
      toast.error(error.message);
    }
  }

  return (
    <Shell
      title="Notificações"
      desc="Avisos de materiais, prazos, fórum e correções."
      action={
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={enable} disabled={browserOn || typeof Notification === 'undefined' || Notification.permission === 'denied'}>
            <Bell size={16} />
            Ativar navegador
          </button>

          <button className="btn-secondary" onClick={all}>
            Marcar todas lidas
          </button>

          <button className="btn-danger" onClick={removeAll}>
            <Trash2 size={16} />
            Apagar todas
          </button>
        </div>
      }
    >
      <p className="muted mb-3 text-sm">Notificações do navegador · {browserStatus}</p>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar notificações">
        <button type="button" className="btn-secondary" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>
          Não lidas ({unreadCount})
        </button>
        <button type="button" className="btn-secondary" aria-pressed={filter === 'read'} onClick={() => setFilter('read')}>
          Lidas
        </button>
      </div>
      <div className="space-y-2">
        {loading &&
          Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}

        {!loading &&
          visibleItems.map((notification) => (
            <div
              key={notification.id}

              className={`w-full text-left card p-4 ${
                !notification.read_at ? 'border-violet-300 bg-violet-50/40' : ''
              }`}
            >
              <div className="flex gap-3">
                <Bell className="text-violet-600 mt-1" size={18} />

                <div className="flex-1">
                  <div className="flex justify-between gap-2">
                                        {notification.read_at ? <b>{notification.title}</b> : (
                      <button type="button" className="text-left font-bold hover:underline"
                        aria-label={'Marcar como lida: ' + notification.title} onClick={() => read(notification.id)}>
                        {notification.title}
                      </button>
                    )}

                    <span className="flex gap-1 shrink-0">
                      <span className="chip">
                        {NOTIF_TYPE_LABELS[notification.type] || notification.type}
                      </span>

                      {!notification.read_at && <span className="chip">Nova</span>}
                    </span>
                  </div>

                  <p className="muted mt-1">{notification.body}</p>

                  <p className="text-xs text-slate-400 mt-2">
                    {new Date(notification.created_at).toLocaleString('pt-BR')}
                  </p>
                </div>

                <button
                  onClick={(event) => {
                    event.stopPropagation();
                    remove(notification.id);
                  }}
                  className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                  title="Apagar notificação"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          ))}

        {!loading && !visibleItems.length && (
          <EmptyState
            icon={Bell}
            title={filter === 'unread' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação lida'}
            text="Você está em dia com os avisos."
          />
        )}
      </div>
    </Shell>
  );
}

/* =========================================================
   PAINEL DO PROFESSOR
========================================================= */

export function ProfessorPanel() {
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [subjects, setSubjects] = useState<any[]>([]);

  const [notice, setNotice] = useState({
    subjectId: '',
    title: '',
    content: '',
    pinned: false,
  });

  useEffect(() => {
    async function loadSubjects() {
      try {
        const response = await api.get('/subjects');

        setSubjects(response.data);

        if (response.data[0]) {
          setNotice((current) => ({
            ...current,
            subjectId: response.data[0].id,
          }));
        }
      } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
        toast.error('Não foi possível carregar as disciplinas.');
      }
    }

    loadSubjects();
  }, [toast]);

  async function publish() {
    if (!notice.title.trim() || !notice.content.trim()) {
      toast.error('Preencha título e comunicado.');
      return;
    }

    setSending(true);

    try {
      await api.post('/notices', notice);

      setNotice((current) => ({
        ...current,
        title: '',
        content: '',
      }));

      toast.success('Aviso publicado e notificação enviada.');
    } catch (error) {
      console.error('Erro ao publicar aviso:', error);
      toast.error('Não foi possível publicar o aviso.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Shell title="Painel do professor" desc="Centralize as principais ações de gestão da turma.">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          { to: '/materiais', title: 'Publicar material', desc: 'PDFs, vídeos, links e exercícios', icon: FileText, tone: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' },
          { to: '/trabalhos', title: 'Gerenciar trabalhos', desc: 'Entregas, correções e feedback', icon: ClipboardCheck, tone: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
          { to: '/quiz/new/build', title: 'Criar quiz', desc: 'Monte uma avaliação para a turma', icon: BookOpen, tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
        ].map(({ to, title, desc, icon: Icon, tone }) => (
          <Link key={to} to={to} className="card group flex items-start gap-3 p-5 transition-colors hover:border-violet-400 dark:hover:border-violet-700">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 grow">
              <h3 className="font-bold">{title}</h3>
              <p className="muted mt-1 text-sm">{desc}</p>
            </div>
            <ArrowRight size={16} className="mt-1 shrink-0 text-slate-400 group-hover:text-violet-500" aria-hidden="true" />
          </Link>
        ))}
      </div>

      <div className="card p-5 mt-5">
        <h3 className="font-bold mb-3">Publicar aviso</h3>

        <select
          className="input mb-2"
          value={notice.subjectId}
          onChange={(e) =>
            setNotice({
              ...notice,
              subjectId: e.target.value,
            })
          }
        >
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </select>

        <input
          className="input mb-2"
          placeholder="Título"
          value={notice.title}
          onChange={(e) =>
            setNotice({
              ...notice,
              title: e.target.value,
            })
          }
        />

        <textarea
          className="input mb-2"
          placeholder="Comunicado"
          value={notice.content}
          onChange={(e) =>
            setNotice({
              ...notice,
              content: e.target.value,
            })
          }
        />

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={notice.pinned}
            onChange={(e) =>
              setNotice({
                ...notice,
                pinned: e.target.checked,
              })
            }
          />
          Fixar aviso
        </label>

        <button className="btn-primary mt-3" onClick={publish} disabled={sending}>
          {sending ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Publicando...
            </>
          ) : (
            <>
              <Bell size={16} />
              Publicar aviso
            </>
          )}
        </button>
      </div>
    </Shell>
  );
}
