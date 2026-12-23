import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleOptionsOrMethodGuard, sendJsonResponse } from './_lib/serverlessEmail.ts';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (handleOptionsOrMethodGuard(req, res, ['GET'])) {
    return;
  }
  sendJsonResponse(res, 200, {
    status: 'ok',
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node',
    uptimeSec: Math.round(process.uptime()),
  });
}
