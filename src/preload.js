'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('webrecx', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),

  window: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    setFullScreen: (value) => ipcRenderer.invoke('win:fullscreen', value),
    setAlwaysOnTop: (value) => ipcRenderer.invoke('win:always-on-top', value),
    onState: (callback) => {
      ipcRenderer.on('win:state', (_event, state) => callback(state))
    }
  },

  capture: {
    prepare: () => ipcRenderer.invoke('capture:prepare'),
    bounds: () => ipcRenderer.invoke('capture:bounds')
  },

  live: {
    start: (code) => ipcRenderer.invoke('live:start', { code }),
    stop: () => ipcRenderer.invoke('live:stop'),
    addresses: () => ipcRenderer.invoke('live:addresses'),
    tunnel: () => ipcRenderer.invoke('live:tunnel')
  },

  onShortcut: (callback) => {
    ipcRenderer.on('shortcut', (_event, command) => callback(command))
  }
})
