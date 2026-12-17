import { createRoot } from 'react-dom/client'
import './theme.css'
import App from './App'
import { captureGithubReturn } from './githubReturn'
captureGithubReturn()
createRoot(document.getElementById('root')!).render(<App />)
