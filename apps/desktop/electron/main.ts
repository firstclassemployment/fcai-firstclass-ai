import { app, BrowserWindow, ipcMain, shell, Menu } from "electron";
import * as fs from "fs";
import * as path from "path";

/**
 * FCAI desktop shell (Electron) with customised user settings.
 * - Settings screen (local, branded): central server URL, startup behaviour
 *   (show Settings vs open FCAI directly), update-check toggle, diagnostics.
 *   Settings persist in userData/fcai-config.json and can be changed any time
 *   via the FCAI app menu or Ctrl+, — including from inside the web app.
 * - Once saved / on direct-open, loads the live FCAI web application
 *   (dashboard, applicants, interviews, reports, settings...).
 * - Secure defaults: contextIsolation, sandbox, no nodeIntegration in web content,
 *   navigation restricted to the configured FCAI origin (external links open in
 *   the system browser).
 */

const DEFAULT_URL = process.env.FCAI_CENTRAL_URL || "https://firstclassemployment.com";

interface FcaiSettings {
  serverUrl: string;
  /** false = show Settings screen on startup (default); true = open FCAI directly. */
  openDirectly: boolean;
  /** Only honoured when an update feed (build.publish.url) is configured in the build. */
  checkUpdates: boolean;
}
const DEFAULT_SETTINGS: FcaiSettings = { serverUrl: DEFAULT_URL, openDirectly: false, checkUpdates: false };

let mainWindow: BrowserWindow | null = null;
let settings: FcaiSettings = { ...DEFAULT_SETTINGS };
let centralUrl = DEFAULT_URL;

function logFile(): string {
  return path.join(app.getPath("userData"), "fcai-desktop.log");
}
function log(message: string) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try { fs.appendFileSync(logFile(), line); } catch { /* logging must never crash the app */ }
  console.log(message);
}
function configPath(): string {
  return path.join(app.getPath("userData"), "fcai-config.json");
}
function loadSettings(): FcaiSettings {
  try {
    const raw = fs.readFileSync(configPath(), "utf-8");
    const parsed = JSON.parse(raw);
    const merged: FcaiSettings = { ...DEFAULT_SETTINGS, ...(parsed || {}) };
    if (typeof merged.serverUrl !== "string" || !/^https?:\/\//i.test(merged.serverUrl)) merged.serverUrl = DEFAULT_URL;
    merged.serverUrl = merged.serverUrl.replace(/\/$/, "");
    merged.openDirectly = merged.openDirectly === true;
    merged.checkUpdates = merged.checkUpdates === true;
    return merged;
  } catch { /* no config yet */ }
  return { ...DEFAULT_SETTINGS };
}
function persistSettings(next: FcaiSettings) {
  settings = { ...next, serverUrl: next.serverUrl.replace(/\/$/, "") };
  centralUrl = settings.serverUrl;
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(settings, null, 2));
}
function resetSettings(): FcaiSettings {
  try { fs.rmSync(configPath(), { force: true }); } catch { /* ignore */ }
  settings = { ...DEFAULT_SETTINGS };
  centralUrl = settings.serverUrl;
  return settings;
}

function originOf(u: string): string {
  try { return new URL(u).origin; } catch { return ""; }
}

function buildMenu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "FCAI",
      submenu: [
        { label: "Open FCAI", accelerator: "CommandOrControl+Enter", click: () => showCentralApp() },
        { label: "Settings…", accelerator: "CommandOrControl+,", click: () => showConnectionScreen() },
        { type: "separator" },
        { label: "Reload", accelerator: "CommandOrControl+R", role: "reload" },
        { label: "Toggle Developer Tools", accelerator: "CommandOrControl+Shift+I", role: "toggleDevTools" },
        { type: "separator" },
        { label: "Quit FCAI", accelerator: "CommandOrControl+Q", role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { label: "Undo", accelerator: "CommandOrControl+Z", role: "undo" },
        { label: "Redo", accelerator: "CommandOrControl+Shift+Z", role: "redo" },
        { type: "separator" },
        { label: "Cut", accelerator: "CommandOrControl+X", role: "cut" },
        { label: "Copy", accelerator: "CommandOrControl+C", role: "copy" },
        { label: "Paste", accelerator: "CommandOrControl+V", role: "paste" },
        { label: "Select All", accelerator: "CommandOrControl+A", role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { label: "Zoom In", accelerator: "CommandOrControl+Plus", role: "zoomIn" },
        { label: "Zoom Out", accelerator: "CommandOrControl+-", role: "zoomOut" },
        { label: "Actual Size", accelerator: "CommandOrControl+0", role: "resetZoom" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  buildMenu();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    title: "FCAI – First Class AI",
    backgroundColor: "#0f2048",
    icon: path.join(__dirname, "../build/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    const allowed = originOf(centralUrl);
    if (originOf(url) !== allowed && !url.startsWith("file://")) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("did-fail-load", (_e, code, desc, url) => {
    log(`Failed to load ${url} (${code} ${desc})`);
  });

  if (settings.openDirectly) {
    log("Startup behaviour: opening FCAI directly (Settings skipped).");
    showCentralApp();
  } else {
    showConnectionScreen();
  }
  mainWindow.on("closed", () => { mainWindow = null; });
}

function localRendererPath(): string {
  // dist/index.html sits one level above dist-electron/
  return path.join(__dirname, "../dist/index.html");
}

function showConnectionScreen() {
  if (!mainWindow) return;
  const file = localRendererPath();
  if (fs.existsSync(file)) {
    void mainWindow.loadFile(file);
  } else {
    log(`Renderer not found at ${file}; loading central app directly.`);
    void mainWindow.loadURL(centralUrl);
  }
}

function showCentralApp() {
  if (!mainWindow) return;
  log(`Loading central FCAI app at ${centralUrl}`);
  void mainWindow.loadURL(centralUrl).catch((e) => {
    log(`Central app load failed: ${String(e)}`);
    showConnectionScreen();
  });
}

function initAutoUpdate() {
  try {
    if (!settings.checkUpdates) {
      log("Auto-update check disabled in Settings — skipping.");
      return;
    }
    // Only initialise when a real update feed URL is configured in package.json build.publish.url;
    // otherwise skip silently (no update server in this delivery).
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf-8"));
      const publishUrl = pkg?.build?.publish?.url;
      if (!publishUrl) { log("Auto-update enabled in Settings but no publish URL is configured — skipping."); return; }
    } catch { /* fall through to updater attempt below */ }
    const { autoUpdater } = require("electron-updater") as typeof import("electron-updater");
    autoUpdater.logger = null;
    autoUpdater.autoDownload = false;
    autoUpdater.on("error", (err) => log(`Auto-update error: ${String(err)}`));
    autoUpdater.on("update-available", (info) => log(`Update available: ${info.version}`));
    void autoUpdater.checkForUpdates().catch((e) => log(`Auto-update check skipped: ${String(e)}`));
  } catch (e) {
    log(`Auto-update unavailable: ${String(e)}`);
  }
}

app.whenReady().then(() => {
  settings = loadSettings();
  centralUrl = settings.serverUrl;
  createWindow();
  initAutoUpdate();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

ipcMain.handle("fcai:get-config", () => ({ ...settings, logPath: logFile() }));
ipcMain.handle("fcai:log-path", () => logFile());
ipcMain.handle("fcai:save-config", (_event, input: any) => {
  // Accept either a full settings object (current UI) or a bare URL string (back-compat).
  const next: FcaiSettings = typeof input === "string"
    ? { ...settings, serverUrl: input }
    : {
        serverUrl: String(input?.serverUrl || settings.serverUrl),
        openDirectly: input?.openDirectly === true,
        checkUpdates: input?.checkUpdates === true,
      };
  const cleaned = next.serverUrl.trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(cleaned)) return { ok: false, error: "Enter a valid http(s) URL, e.g. https://firstclassemployment.com" };
  try {
    persistSettings({ ...next, serverUrl: cleaned });
    log(`Settings saved: serverUrl=${centralUrl} openDirectly=${settings.openDirectly} checkUpdates=${settings.checkUpdates}`);
    return { ok: true, ...settings };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
ipcMain.handle("fcai:reset-config", () => {
  const restored = resetSettings();
  log("Settings reset to defaults.");
  showConnectionScreen();
  return { ok: true, ...restored, logPath: logFile() };
});
ipcMain.handle("fcai:open-log-folder", async () => {
  const folder = path.dirname(logFile());
  const err = await shell.openPath(folder);
  return { ok: err === "", error: err || undefined, folder };
});
ipcMain.handle("fcai:show-settings", () => { showConnectionScreen(); return { ok: true }; });
ipcMain.handle("fcai:open-app", () => { showCentralApp(); return { ok: true }; });
ipcMain.handle("fcai:check-server", async (_event, serverUrl: string) => {
  const base = String(serverUrl || centralUrl).replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/ai/health`, { signal: AbortSignal.timeout(8000) });
    const body: any = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, provider: body?.data?.provider || null, detail: body?.data || null };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
