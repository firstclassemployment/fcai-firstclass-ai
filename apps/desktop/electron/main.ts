import { app, BrowserWindow, ipcMain, shell, Menu } from "electron";
import * as fs from "fs";
import * as path from "path";

/**
 * FCAI desktop shell (Electron).
 * - Loads the LOCAL branded connection screen first.
 * - Once a central server URL is saved, loads the live FCAI web application
 *   (same staff UI: dashboard, applicants, interviews, reports, settings...).
 * - Secure defaults: contextIsolation, sandbox, no nodeIntegration in web content,
 *   navigation restricted to the configured FCAI origin (external links open in
 *   the system browser).
 */

const DEFAULT_URL = process.env.FCAI_CENTRAL_URL || "https://firstclassemployment.com";
let mainWindow: BrowserWindow | null = null;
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
function loadConfig(): string {
  try {
    const raw = fs.readFileSync(configPath(), "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.serverUrl === "string" && /^https?:\/\//i.test(parsed.serverUrl)) {
      return parsed.serverUrl.replace(/\/$/, "");
    }
  } catch { /* no config yet */ }
  return DEFAULT_URL;
}
function saveConfig(url: string) {
  centralUrl = url.replace(/\/$/, "");
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify({ serverUrl: centralUrl }, null, 2));
}

function originOf(u: string): string {
  try { return new URL(u).origin; } catch { return ""; }
}

function createWindow() {
  Menu.setApplicationMenu(null);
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

  showConnectionScreen();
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
    // Only initialise when a real update feed URL is configured in package.json build.publish.url;
    // otherwise log once and skip silently (no update server in this delivery).
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf-8"));
      const publishUrl = pkg?.build?.publish?.url;
      if (!publishUrl) { log("Auto-update not configured (no publish URL) — skipping update check."); return; }
    } catch { /* fall through to updater attempt below */ }
    // electron-updater is optional: only active when a publish URL is configured
    // in package.json ("build.publish.url"). Without it the app simply logs and continues.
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
  centralUrl = loadConfig();
  createWindow();
  initAutoUpdate();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

ipcMain.handle("fcai:get-config", () => ({ serverUrl: centralUrl, logPath: logFile() }));
ipcMain.handle("fcai:log-path", () => logFile());
ipcMain.handle("fcai:save-config", (_event, serverUrl: string) => {
  const cleaned = String(serverUrl || "").trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(cleaned)) return { ok: false, error: "Enter a valid http(s) URL, e.g. https://firstclassemployment.com" };
  try {
    saveConfig(cleaned);
    log(`Server URL saved: ${centralUrl}`);
    return { ok: true, serverUrl: centralUrl };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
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
