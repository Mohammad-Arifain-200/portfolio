import type { IncomingMessage, ServerResponse } from 'node:http';
import { createExpressApp } from '../server.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await createExpressApp();
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
