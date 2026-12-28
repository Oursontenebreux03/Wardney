import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyTheme } from './pages/SettingsPage'
import './ui/install'
import './index.css'

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ((localStorage.getItem('wardney-theme') ?? 'auto') === 'auto') applyTheme('auto') })
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
