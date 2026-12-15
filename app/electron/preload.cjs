const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mistakeBridge', {
  getEnvStatus: () => ipcRenderer.invoke('env:status'),
  fetchMistakes: (userIdOverride) => ipcRenderer.invoke('mistakes:fetch', userIdOverride),
  upsertMistake: (item, userIdOverride) => ipcRenderer.invoke('mistakes:upsert', { item, userIdOverride }),
  deleteMistake: (id, userIdOverride) => ipcRenderer.invoke('mistakes:delete', { id, userIdOverride }),
  generateQuiz: (mistakes) => ipcRenderer.invoke('ai:quiz', mistakes),
  extractTrap: (rawNote) => ipcRenderer.invoke('ai:extractTrap', rawNote),
});
