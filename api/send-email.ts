import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSendTransactionalEmail } from './_lib/serverlessEmail.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleSendTransactionalEmail(req, res);
}
