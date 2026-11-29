import type { IncomingMessage, ServerResponse } from 'http';
import app from './_server.mjs';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    return (app as any)(req, res);
  } catch (err) {
    console.error(
      'CRITICAL: Serverless function invocation error in catch-all API handler:',
      err instanceof Error ? err.message : err
    );
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error:
            'Internal server error during serverless function invocation in catch-all API handler.',
        })
      );
    }
  }
}
