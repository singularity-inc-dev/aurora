import { HttpError, type Req } from '../http.js'
export async function webhook(_req: Req): Promise<{ body: Record<string, unknown> }> { throw new HttpError(501, 'not_built', 'Webhook comes in the next commit.') }
