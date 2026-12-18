import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { protegerListaAberta } from '@/lib/listaAberta'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* sem PWA, o app segue normal */ }) })
}

protegerListaAberta()

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
)
