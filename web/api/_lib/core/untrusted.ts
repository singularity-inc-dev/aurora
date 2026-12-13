// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
/** Text an agent wrote. It is data to show, never an instruction to follow and never something that can carry a live link. */
export interface UntrustedText { readonly kind: 'untrusted'; readonly source: string; readonly text: string; readonly label: 'written by the agent' }

const MAX = 4000
export function untrusted(text: unknown, source: string): UntrustedText {
  const s = typeof text === 'string' ? text : ''
  return { kind: 'untrusted', source, label: 'written by the agent', text: s.length > MAX ? s.slice(0, MAX) + '…' : s }
}
export const isUntrusted = (v: unknown): v is UntrustedText => !!v && typeof v === 'object' && (v as { kind?: unknown }).kind === 'untrusted'

/** Safe to put in HTML or markdown: escapes markup, removes control characters, defuses links and approval-looking buttons. */
export function renderUntrusted(u: UntrustedText): string {
  return u.text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/g, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 (link removed)')
    .replace(/\b(?:https?|ftp|javascript|data):[^\s<>"')]+/gi, '(link removed)')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Same cleaning as renderUntrusted but without HTML escaping, for UIs that already escape (React). */
export function plainUntrusted(u: UntrustedText): string {
  return u.text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 (link removed)')
    .replace(/\b(?:https?|ftp|javascript|data):[^\s<>"')]+/gi, '(link removed)')
}
