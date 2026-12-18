/** Test helper: add a person the way the product does it (an invite, then the join link). Mail is not set up in these tests, so the link comes back in the reply. */
export type Act = (action: string, body: unknown, tok?: string) => Promise<{ status: number; json: any }>
export const emailFor = (name: string) => `${name.toLowerCase()}@example.test`
let latestLink: () => string | null = () => null
/** Tests that capture mail tell this helper how to find the newest join link in it. */
export const linkFromMail = (f: () => string | null) => { latestLink = f }
export async function invitePerson(act: Act, adminToken: string, name: string, pin: string, role: 'member' | 'admin' = 'member', agentTool?: 'hardy' | 'own') {
  const inv = await act('invite-create', { name, email: emailFor(name), role, ...(agentTool ? { agentTool } : {}) }, adminToken)
  if (inv.status !== 201) return inv
  const link = inv.json.link ?? latestLink()
  return act('join', { token: String(link).split('/join/')[1].split(/\s/)[0], name, pin, ...(agentTool ? { agentTool } : {}) })
}
