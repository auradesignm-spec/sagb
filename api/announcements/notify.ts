import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleGeneralAnnouncementNotify } from '../_lib/serverlessEmail.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleGeneralAnnouncementNotify(req, res);
}
