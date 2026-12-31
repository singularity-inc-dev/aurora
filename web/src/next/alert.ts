/** The line on the credits dial: how much may be used before Aurora speaks up. Remembered on this computer. */
const KEY = 'aurora-credit-line'
export const creditLine = () => { try { const n = Number(localStorage.getItem(KEY)); return n >= 5 && n <= 100 ? n : 80 } catch { return 80 } }
export const setCreditLine = (n: number) => { try { localStorage.setItem(KEY, String(n)) } catch { /* private window: only until the page closes */ } }
/** Which part of Hardy's credits is gone: what he used this month against that plus what is left. */
export const usedPart = (c: { left: number; used: Array<{ who: string; credits: number }> }) => { const used = c.used.filter(u => u.who === 'hardy').reduce((n, u) => n + u.credits, 0), all = used + Math.max(0, c.left); return { used, all, part: all ? used / all : 0 } }
