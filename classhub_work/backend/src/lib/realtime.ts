import jwt from 'jsonwebtoken';
import { getJwtSecret } from './env';

const audience = 'classhub-realtime';
const signingKey = () => getJwtSecret() + ':realtime';

export function issueRealtimeTicket(user: { id: string; name: string }): string {
  return jwt.sign({ name: user.name }, signingKey(), { subject: user.id, audience, expiresIn: '45s' });
}

export function verifyRealtimeTicket(ticket: string): { id: string; name: string } {
  const payload = jwt.verify(ticket, signingKey(), { audience, algorithms: ['HS256'] });
  if (typeof payload === 'string' || !payload.sub || typeof payload.name !== 'string') {
    throw new Error('Credencial de tempo real inválida.');
  }
  return { id: payload.sub, name: payload.name };
}
