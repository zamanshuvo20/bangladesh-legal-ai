import type { IncomingMessage, ServerResponse } from 'http';
import app from '../../server.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (!req.url || req.url === '/' || req.url === '') {
    req.url = '/api/assistant/query';
  }
  return (app as any)(req, res);
}
