import type { ReactNode } from 'react'
export const Bar = ({ pct, big }: { pct: number; big?: boolean }) => <div className={'bar' + (big ? ' big' : '')}><i style={{ width: pct + '%' }} /></div>
export const Title = ({ children, pills, cap }: { children: ReactNode; pills?: string[]; cap?: string }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}>
    <h1 className="h1">{children}</h1>{pills?.map(p => <span key={p} className="pill">{p}</span>)}{cap && <span className="cap">{cap}</span>}
  </div>
)
export const Example = ({ children = 'Example data' }: { children?: ReactNode }) => <span className="cap">{children}</span>
export const WillNot = () => (
  <div className="panel" style={{ padding: 20 }}>
    <strong>Hardy will not</strong>
    <ul style={{ margin: '10px 0 0', paddingLeft: 18, color: 'var(--mute)', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <li>Merge to main without a human.</li><li>Spend above the cap.</li><li>Touch secrets or deploy to production.</li><li>Act without writing it to the ledger.</li>
    </ul>
  </div>
)
