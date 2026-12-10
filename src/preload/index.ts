import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

function listen<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: unknown, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.off(channel, listener)
}

const api: Api = {
  info: () => ipcRenderer.invoke('app:info'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  copy: (text) => ipcRenderer.invoke('clipboard:write', text),
  toggleFullScreen: () => ipcRenderer.invoke('window:toggle-full-screen'),
  setAlwaysOnTop: (value) => ipcRenderer.invoke('window:always-on-top', value),
  controlPlayback: (action) => ipcRenderer.invoke('guest:playback', action),
  startServer: (code) => ipcRenderer.invoke('live:start', code),
  startTunnel: () => ipcRenderer.invoke('live:tunnel'),
  stopSharing: () => ipcRenderer.invoke('live:stop'),
  onWindowState: (callback) => listen('window:state', callback),
  onShortcut: (callback) => listen('shortcut', callback)
}

contextBridge.exposeInMainWorld('webrecx', api)
