const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vibe', {
  setExpanded: (value) => ipcRenderer.invoke('window:set-expanded', value),
  startWindowDrag: () => ipcRenderer.invoke('window:drag-start'),
  moveWindowDrag: () => ipcRenderer.invoke('window:drag-move'),
  endWindowDrag: () => ipcRenderer.invoke('window:drag-end'),
  hide: () => ipcRenderer.invoke('window:hide'),
  quit: () => ipcRenderer.invoke('app:quit'),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  searchTrack: (query) => ipcRenderer.invoke('search-track', query),
  searchTracks: (query) => ipcRenderer.invoke('search-tracks', query),
  resolveTrack: (videoId) => ipcRenderer.invoke('resolve-track', videoId),
  onExpanded: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('window:expanded', listener);
    return () => ipcRenderer.removeListener('window:expanded', listener);
  },
});
