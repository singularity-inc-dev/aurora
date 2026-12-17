export type Remaining = { live: boolean; days: number; hours: number; minutes: number; seconds: number }
/** Time left until `target` (ISO string). An unreadable date counts as live, so a typo never hides the app. */
export function remaining(target: string, now = Date.now()): Remaining {
  const t = Date.parse(target)
  const ms = Number.isFinite(t) ? t - now : 0
  if (ms <= 0) return { live: true, days: 0, hours: 0, minutes: 0, seconds: 0 }
  const s = Math.floor(ms / 1000)
  return { live: false, days: Math.floor(s / 86400), hours: Math.floor(s % 86400 / 3600), minutes: Math.floor(s % 3600 / 60), seconds: s % 60 }
}
