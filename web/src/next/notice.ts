import type { Job } from './types'

const KEY = 'aurora-notice'
/** Whether this person asked this browser to speak up when a job needs them. */
export const wantsNotice = () => { try { return localStorage.getItem(KEY) === '1' && typeof Notification === 'function' && Notification.permission === 'granted' } catch { return false } }
export const wantNotice = (on: boolean) => { try { on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY) } catch { /* not remembered */ } }
/** The person's own jobs that became ready or stuck since the last look. */
export const turned = (was: ReadonlyMap<string, string>, jobs: Array<Pick<Job, 'id' | 'state' | 'owner' | 'title'>>, me: string) => jobs.filter(j => j.owner === me && ['ready', 'stuck'].includes(j.state) && was.has(j.id) && was.get(j.id) !== j.state)
export function notice(j: Pick<Job, 'id' | 'state' | 'title'>) {
  try { const n = new Notification(j.state === 'ready' ? 'Done, and ready for your yes' : 'Stuck, and needs you', { body: j.title, icon: '/assets/aurora-logo.png', tag: j.id }); n.onclick = () => { window.focus(); location.hash = 'result-' + j.id; n.close() } } catch { /* some phones only allow this from an installed app */ }
}
