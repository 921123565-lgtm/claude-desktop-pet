const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Pet window → Main
  fileDropped: (filePath) => ipcRenderer.invoke('file-dropped', filePath),
  openChat: () => ipcRenderer.send('open-chat'),
  movePet: (dx, dy) => ipcRenderer.send('move-pet', dx, dy),

  // Chat window → Main
  sendMessage: (message) => ipcRenderer.send('chat-message', message),
  killCli: () => ipcRenderer.send('kill-cli'),
  minimizeWindow: () => ipcRenderer.send('minimize-window'),
  closeWindow: () => ipcRenderer.send('close-window'),

  // Main → Chat window listeners
  onCliOutput: (callback) => {
    ipcRenderer.on('cli-output', (event, data) => callback(data));
  },
  onCliDone: (callback) => {
    ipcRenderer.on('cli-done', (event, code) => callback(code));
  },
  onSetContext: (callback) => {
    ipcRenderer.on('set-context', (event, msg) => callback(msg));
  },
});
