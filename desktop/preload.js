const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nexoraDesktop", {
  isDesktop: true,
  retryConnection: () => ipcRenderer.send("nexora:retry"),
});
