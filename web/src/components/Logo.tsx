import { useState } from 'react'
// Real files go in web/public/assets/: logo-tile.png (dark, 30px, radius 8) and logo-mark.png (light, 27px wide).
// Until they exist, a drawn placeholder shows instead.
export default function Logo({ theme }: { theme: 'dark' | 'light' }) {
  const [missing, setMissing] = useState<Record<string, boolean>>({})
  const dark = theme === 'dark'
  const file = dark ? 'logo-tile' : 'logo-mark'
  if (!missing[file]) {
    return <img src={`/assets/${file}.png`} alt="Aurora" onError={() => setMissing(m => ({ ...m, [file]: true }))}
      style={dark ? { width: 30, height: 30, borderRadius: 8 } : { width: 27, height: 'auto' }} />
  }
  return dark ? (
    <svg width="30" height="30" viewBox="0 0 30 30" role="img" aria-label="Aurora"><rect width="30" height="30" rx="8" fill="#0FB87A" /><path d="M7 22 15 8l8 14" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ) : (
    <svg width="27" height="27" viewBox="0 0 27 27" role="img" aria-label="Aurora"><path d="M4 22 13.5 5 23 22" fill="none" stroke="#1FD43B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
  )
}
