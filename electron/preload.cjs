const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vibe', {
  setExpanded: (value) => ipcRenderer.invoke('window:set-expanded', value),
  hide: () => ipcRenderer.invoke('window:hide'),
  quit: () => ipcRenderer.invoke('app:quit'),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  requestJamendo: (params) => ipcRenderer.invoke('jamendo:request', params),
  onExpanded: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('window:expanded', listener);
    return () => ipcRenderer.removeListener('window:expanded', listener);
  },
});