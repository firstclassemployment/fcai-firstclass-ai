export interface FcaiDesktopBridge {
  getConfig: () => Promise<{ serverUrl: string; logPath: string }>;
  saveConfig: (serverUrl: string) => Promise<{ ok: boolean; serverUrl?: string; error?: string }>;
  openApp: () => Promise<{ ok: boolean }>;
  checkServer: (serverUrl: string) => Promise<{ ok: boolean; status?: number; provider?: string | null; error?: string; detail?: unknown }>;
  getLogPath: () => Promise<string>;
}

declare global {
  interface Window {
    fcaiDesktop?: FcaiDesktopBridge;
  }
}
