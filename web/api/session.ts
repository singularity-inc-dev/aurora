import { HttpError, bodyOf, route } from './_lib/http.js'
import { OWNERS, authMode, issueToken, pinOk } from './_lib/auth.js'

/** Signs an owner in. With OWNER_PIN_* or DEMO_PIN set, the PIN must match. Without them the demo is open: GET shows which. */
export default route(['GET', 'POST'], async req => {
  if (req.method === 'GET') return { body: { mode: authMode(), owners: OWNERS } }
  const b = bodyOf(req)
  const owner = typeof b.owner === 'string' ? b.owner.toLowerCase() : ''
  if (!(OWNERS as readonly string[]).includes(owner)) throw new HttpError(400, 'bad_owner', 'Unknown owner.')
  if (!pinOk(owner, b.pin)) throw new HttpError(401, 'bad_pin', 'That PIN is not right.')
  return { body: { owner, token: issueToken(owner), mode: authMode() } }
})
