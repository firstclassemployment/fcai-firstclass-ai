import { contextBridge, ipcRenderer } from "electron";

/**
 * Minimal, safe bridge for the desktop Settings/customiser screen.
 * Exposes settings read/save/reset, logo choose/clear, server check,
 * log-folder open, refresh and navigation helpers only.
 */
contextBridge.exposeInMainWorld("fcaiDesktop", {
  getConfig: () => ipcRenderer.invoke("fcai:get-config"),
  saveConfig: (settings: { serverUrl: string; openDirectly: boolean; checkUpdates: boolean; accentColor?: string; showMenuBar?: boolean; updateFeedUrl?: string; autoSubmitVoice?: boolean; autoSubmitPauseSec?: number; voiceOnly?: boolean; ttsEnabled?: boolean; showTtsControls?: boolean }) =>
    ipcRenderer.invoke("fcai:save-config", settings),
  resetConfig: () => ipcRenderer.invoke("fcai:reset-config"),
  chooseLogo: () => ipcRenderer.invoke("fcai:choose-logo"),
  clearLogo: () => ipcRenderer.invoke("fcai:clear-logo"),
  refreshApp: () => ipcRenderer.invoke("fcai:refresh-app"),
  checkForUpdates: () => ipcRenderer.invoke("fcai:check-updates"),
  installUpdate: () => ipcRenderer.invoke("fcai:install-update"),
  onUpdateEvent: (cb: (event: any) => void) => {
    const handler = (_e: any, payload: any) => cb(payload);
    ipcRenderer.on("fcai:update-event", handler);
    return () => ipcRenderer.removeListener("fcai:update-event", handler);
  },
  getServerLogo: () => ipcRenderer.invoke("fcai:get-server-logo"),
  syncLogoToServer: () => ipcRenderer.invoke("fcai:sync-logo-to-server"),
  openLogFolder: () => ipcRenderer.invoke("fcai:open-log-folder"),
  openApp: () => ipcRenderer.invoke("fcai:open-app"),
  signOut: () => ipcRenderer.invoke("fcai:sign-out"),
  showSettings: () => ipcRenderer.invoke("fcai:show-settings"),
  checkServer: (serverUrl: string) => ipcRenderer.invoke("fcai:check-server", serverUrl),
  getLogPath: () => ipcRenderer.invoke("fcai:log-path"),
});
