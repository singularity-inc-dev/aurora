import { createRoot } from 'react-dom/client'
import AppNext from './next/AppNext'
import { captureGithubReturn } from './githubReturn'

captureGithubReturn()
// Stripe sends the browser back with ?billing=success or ?billing=cancelled: open the right page and clean the address.
const paid = new URLSearchParams(location.search).get('billing')
if (paid) history.replaceState(null, '', location.pathname + (paid === 'success' ? '#paid' : '#cancelled'))
createRoot(document.getElementById('root')!).render(<AppNext />)
