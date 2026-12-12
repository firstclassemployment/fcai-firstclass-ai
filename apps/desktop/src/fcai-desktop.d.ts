export interface FcaiDesktopSettings {
  serverUrl: string;
  openDirectly: boolean;
  checkUpdates: boolean;
  accentColor: string;
  logoPath: string;
  showMenuBar: boolean;
  updateFeedUrl: string;
  autoSubmitVoice: boolean;
  autoSubmitPauseSec: number;
  voiceOnly: boolean;
  ttsEnabled: boolean;
  showTtsControls: boolean;
  appVersion?: string;
  logPath?: string;
  logoDataUrl?: string | null;
  ok?: boolean;
  error?: string;
  canceled?: boolean;
}

export interface FcaiDesktopBridge {
  getConfig: () => Promise<FcaiDesktopSettings>;
  saveConfig: (settings: { serverUrl: string; openDirectly: boolean; checkUpdates: boolean; accentColor?: string; showMenuBar?: boolean; updateFeedUrl?: string; autoSubmitVoice?: boolean; autoSubmitPauseSec?: number; voiceOnly?: boolean; ttsEnabled?: boolean; showTtsControls?: boolean }) => Promise<FcaiDesktopSettings>;
  resetConfig: () => Promise<FcaiDesktopSettings>;
  chooseLogo: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; logoPath?: string; logoDataUrl?: string | null }>;
  clearLogo: () => Promise<{ ok: boolean; error?: string; logoDataUrl?: string | null }>;
  refreshApp: () => Promise<{ ok: boolean }>;
  checkForUpdates: () => Promise<{ ok: boolean; currentVersion: string; updateAvailable?: boolean; version?: string; error?: string }>;
  installUpdate: () => Promise<{ ok: boolean; error?: string }>;
  onUpdateEvent: (cb: (event: any) => void) => () => void;
  getServerLogo: () => Promise<{ ok: boolean; logoDataUrl: string | null }>;
  syncLogoToServer: () => Promise<{ ok: boolean; error?: string }>;
  openLogFolder: () => Promise<{ ok: boolean; error?: string; folder?: string }>;
  openApp: () => Promise<{ ok: boolean }>;
  signOut: () => Promise<{ ok: boolean; error?: string }>;
  showSettings: () => Promise<{ ok: boolean }>;
  checkServer: (serverUrl: string) => Promise<{ ok: boolean; status?: number; provider?: string | null; error?: string; detail?: unknown }>;
  getLogPath: () => Promise<string>;
}

declare global {
  interface Window {
    fcaiDesktop?: FcaiDesktopBridge;
  }
}
