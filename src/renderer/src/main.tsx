import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'

const root = document.getElementById('root')
if (root) void window.webrecx.info().then((info) => createRoot(root).render(<App info={info} />))
