const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bridge', {
  status: () => ipcRenderer.invoke('status'),
  login: (id) => ipcRenderer.invoke('login', id),
  logout: () => ipcRenderer.invoke('logout'),
  state: () => ipcRenderer.invoke('state'),
  control: (action, value) => ipcRenderer.invoke('control', action, value),
  library: (kind, q) => ipcRenderer.invoke('library', kind, q),
  play: (uri) => ipcRenderer.invoke('play', uri),
  lyrics: (track) => ipcRenderer.invoke('lyrics', track),
  fullscreen: () => ipcRenderer.invoke('fullscreen'),
  transcribe: (buffer, offset, duration, text) => ipcRenderer.invoke('transcribe', buffer, offset, duration, text),
  wallpaper: () => ipcRenderer.invoke('wallpaper'),
  onCommand: (fn) => ipcRenderer.on('cmd', (e, cmd) => fn(cmd)),
});
