import { contextBridge, ipcRenderer } from "electron";

/**
 * Minimal, safe bridge: the renderer (local config screen) can read/save the
 * central server URL and ask the main process to open the FCAI web app.
 * No Node, filesystem or shell access is exposed to web content.
 */
contextBridge.exposeInMainWorld("fcaiDesktop", {
  getConfig: () => ipcRenderer.invoke("fcai:get-config"),
  saveConfig: (serverUrl: string) => ipcRenderer.invoke("fcai:save-config", serverUrl),
  openApp: () => ipcRenderer.invoke("fcai:open-app"),
  checkServer: (serverUrl: string) => ipcRenderer.invoke("fcai:check-server", serverUrl),
  getLogPath: () => ipcRenderer.invoke("fcai:log-path"),
});
