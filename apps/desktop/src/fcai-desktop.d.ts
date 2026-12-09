export interface FcaiDesktopSettings {
  serverUrl: string;
  openDirectly: boolean;
  checkUpdates: boolean;
  logPath?: string;
  ok?: boolean;
  error?: string;
}

export interface FcaiDesktopBridge {
  getConfig: () => Promise<FcaiDesktopSettings>;
  saveConfig: (settings: { serverUrl: string; openDirectly: boolean; checkUpdates: boolean }) => Promise<FcaiDesktopSettings>;
  resetConfig: () => Promise<FcaiDesktopSettings>;
  openLogFolder: () => Promise<{ ok: boolean; error?: string; folder?: string }>;
  openApp: () => Promise<{ ok: boolean }>;
  showSettings: () => Promise<{ ok: boolean }>;
  checkServer: (serverUrl: string) => Promise<{ ok: boolean; status?: number; provider?: string | null; error?: string; detail?: unknown }>;
  getLogPath: () => Promise<string>;
}

declare global {
  interface Window {
    fcaiDesktop?: FcaiDesktopBridge;
  }
}
