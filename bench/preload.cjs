const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('bench', {
  snap: (name) => ipcRenderer.invoke('snap', name),
  save: (name, bytes) => ipcRenderer.invoke('save', name, bytes),
  done: (result) => ipcRenderer.invoke('done', result)
})
