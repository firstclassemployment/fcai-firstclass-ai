import { contextBridge, ipcRenderer } from "electron";

/**
 * Minimal, safe bridge for the desktop Settings screen.
 * Exposes settings read/save/reset, server check, log-folder open and
 * navigation helpers only — no Node, filesystem or shell access.
 */
contextBridge.exposeInMainWorld("fcaiDesktop", {
  getConfig: () => ipcRenderer.invoke("fcai:get-config"),
  saveConfig: (settings: { serverUrl: string; openDirectly: boolean; checkUpdates: boolean }) =>
    ipcRenderer.invoke("fcai:save-config", settings),
  resetConfig: () => ipcRenderer.invoke("fcai:reset-config"),
  openLogFolder: () => ipcRenderer.invoke("fcai:open-log-folder"),
  openApp: () => ipcRenderer.invoke("fcai:open-app"),
  showSettings: () => ipcRenderer.invoke("fcai:show-settings"),
  checkServer: (serverUrl: string) => ipcRenderer.invoke("fcai:check-server", serverUrl),
  getLogPath: () => ipcRenderer.invoke("fcai:log-path"),
});
