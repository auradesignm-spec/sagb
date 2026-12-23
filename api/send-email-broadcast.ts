import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSendTransactionalEmailBroadcast } from './_lib/serverlessEmail.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleSendTransactionalEmailBroadcast(req, res);
}
