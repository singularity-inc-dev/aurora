import { createRoot } from 'react-dom/client'
import AppNext from '../src/next/AppNext'
import { pretend } from './server'
pretend()
createRoot(document.getElementById('root')!).render(<AppNext note="Preview with made-up people and jobs. The real app uses these same screens with your server." />)
