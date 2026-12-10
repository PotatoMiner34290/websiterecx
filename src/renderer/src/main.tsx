import { createRoot } from 'react-dom/client'
import { App } from './App'
import { native } from './lib/native'
import './style.css'

const root = document.getElementById('root')
if (root) void native.startUrl().then((startUrl) => createRoot(root).render(<App startUrl={startUrl} />))
