import { app, BrowserWindow, ipcMain, shell, Menu, dialog, nativeImage, session } from "electron";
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

const DEFAULT_URL = process.env.FCAI_CENTRAL_URL || "https://fcai.firstclassemployment.com";

interface FcaiSettings {
  serverUrl: string;
  /** false = show Settings screen on startup (default); true = open FCAI directly. */
  openDirectly: boolean;
  /** Only honoured when an update feed (build.publish.url) is configured in the build. */
  checkUpdates: boolean;
  /** Accent colour for the desktop Settings branding (hex, e.g. First Class gold #c9a227). */
  accentColor: string;
  /** Custom logo file name inside userData ("" = default FCAI/FCE logo). */
  logoPath: string;
  /** Menu-bar visibility toggle (default shown). */
  showMenuBar: boolean;
}
const DEFAULT_SETTINGS: FcaiSettings = {
  serverUrl: DEFAULT_URL,
  openDirectly: false,
  checkUpdates: false,
  accentColor: "#c9a227",
  logoPath: "",
  showMenuBar: true,
};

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
    if (typeof merged.accentColor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(merged.accentColor)) merged.accentColor = DEFAULT_SETTINGS.accentColor;
    if (typeof merged.logoPath !== "string" || /[/\\]/.test(merged.logoPath)) merged.logoPath = "";
    merged.showMenuBar = merged.showMenuBar !== false;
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
  try { if (settings.logoPath) fs.rmSync(path.join(app.getPath("userData"), settings.logoPath), { force: true }); } catch { /* ignore */ }
  try { fs.rmSync(configPath(), { force: true }); } catch { /* ignore */ }
  settings = { ...DEFAULT_SETTINGS };
  centralUrl = settings.serverUrl;
  return settings;
}

function logoFullPath(): string | null {
  if (!settings.logoPath) return null;
  const p = path.join(app.getPath("userData"), settings.logoPath);
  return fs.existsSync(p) ? p : null;
}
function logoDataUrl(): string | null {
  const p = logoFullPath();
  if (!p) return null;
  try {
    const ext = path.extname(p).toLowerCase();
    const mime = ext === ".svg" ? "image/svg+xml" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
    return `data:${mime};base64,${fs.readFileSync(p).toString("base64")}`;
  } catch { return null; }
}
function applyWindowIcon() {
  if (!mainWindow) return;
  try {
    const p = logoFullPath();
    if (p) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) { mainWindow.setIcon(img.resize({ width: 256, height: 256 })); return; }
    }
    mainWindow.setIcon(nativeImage.createFromPath(path.join(__dirname, "../build/icon.png")));
  } catch { /* keep existing icon */ }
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
        { type: "separator" },
        {
          label: "Menu Bar",
          type: "checkbox",
          checked: settings.showMenuBar,
          click: (item) => {
            settings = { ...settings, showMenuBar: item.checked };
            persistSettings(settings);
            mainWindow?.setMenuBarVisibility(item.checked);
            log(`Menu bar ${item.checked ? "shown" : "hidden"} (View menu).`);
          },
        },
        { label: "Refresh", accelerator: "CommandOrControl+R", role: "reload" },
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
  mainWindow.setMenuBarVisibility(settings.showMenuBar);
  applyWindowIcon();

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

ipcMain.handle("fcai:get-config", () => ({ ...settings, logPath: logFile(), logoDataUrl: logoDataUrl() }));
ipcMain.handle("fcai:log-path", () => logFile());
ipcMain.handle("fcai:save-config", (_event, input: any) => {
  // Accept either a full settings object (current UI) or a bare URL string (back-compat).
  const next: FcaiSettings = typeof input === "string"
    ? { ...settings, serverUrl: input }
    : {
        serverUrl: String(input?.serverUrl || settings.serverUrl),
        openDirectly: input?.openDirectly === true,
        checkUpdates: input?.checkUpdates === true,
        accentColor: typeof input?.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(input.accentColor) ? input.accentColor : settings.accentColor,
        logoPath: settings.logoPath,
        showMenuBar: input?.showMenuBar !== false,
      };
  const cleaned = next.serverUrl.trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(cleaned)) return { ok: false, error: "Enter a valid http(s) URL, e.g. https://fcai.firstclassemployment.com" };
  try {
    persistSettings({ ...next, serverUrl: cleaned });
    mainWindow?.setMenuBarVisibility(settings.showMenuBar);
    buildMenu(); // refresh Menu Bar checkbox state
    log(`Settings saved: serverUrl=${centralUrl} openDirectly=${settings.openDirectly} checkUpdates=${settings.checkUpdates} accent=${settings.accentColor} menuBar=${settings.showMenuBar}`);
    return { ok: true, ...settings, logoDataUrl: logoDataUrl() };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
ipcMain.handle("fcai:choose-logo", async () => {
  const parent = mainWindow ?? undefined;
  const result = await dialog.showOpenDialog(parent as any, {
    title: "Choose FCAI logo",
    properties: ["openFile"],
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "svg", "webp"] }],
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  const src = result.filePaths[0];
  try {
    const stat = fs.statSync(src);
    if (stat.size > 5 * 1024 * 1024) return { ok: false, error: "Logo file is larger than 5 MB — please choose a smaller image." };
    const ext = path.extname(src).toLowerCase().replace(".", "");
    if (!["png", "jpg", "jpeg", "svg", "webp"].includes(ext)) return { ok: false, error: "Please choose a PNG, JPG, SVG or WebP image." };
    const destName = `custom-logo.${ext === "jpeg" ? "jpg" : ext}`;
    const dest = path.join(app.getPath("userData"), destName);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    persistSettings({ ...settings, logoPath: destName });
    applyWindowIcon();
    log(`Custom logo saved: ${destName} (${stat.size} bytes) and applied as window icon.`);
    return { ok: true, logoPath: destName, logoDataUrl: logoDataUrl() };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
ipcMain.handle("fcai:clear-logo", () => {
  try {
    const p = logoFullPath();
    if (p) fs.rmSync(p, { force: true });
    persistSettings({ ...settings, logoPath: "" });
    applyWindowIcon();
    log("Custom logo removed — default FCAI logo restored.");
    return { ok: true, logoDataUrl: null };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
ipcMain.handle("fcai:get-server-logo", async () => {
  try {
    const res = await fetch(`${centralUrl}/api/branding/logo`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return { ok: false, logoDataUrl: null };
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > 5 * 1024 * 1024) return { ok: false, logoDataUrl: null };
    const mime = (res.headers.get("content-type") || "image/png").split(";")[0].trim();
    return { ok: true, logoDataUrl: `data:${mime};base64,${buf.toString("base64")}` };
  } catch {
    return { ok: false, logoDataUrl: null };
  }
});
ipcMain.handle("fcai:sync-logo-to-server", async () => {
  const p = logoFullPath();
  if (!p) return { ok: false, error: "No local custom logo to sync." };
  try {
    const cookies = await session.defaultSession.cookies.get({ url: centralUrl });
    const fcaiCookie = cookies.find((c) => c.name === "fcai_session");
    if (!fcaiCookie) return { ok: false, error: "Not signed in to FCAI in this app yet — open FCAI, sign in, then upload again to sync to the server." };
    const buf = fs.readFileSync(p);
    const ext = path.extname(p).toLowerCase();
    const mime = ext === ".svg" ? "image/svg+xml" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
    const fd = new FormData();
    fd.append("file", new Blob([buf], { type: mime }), path.basename(p));
    const res = await fetch(`${centralUrl}/api/settings/branding-logo`, {
      method: "POST",
      headers: { Cookie: `${fcaiCookie.name}=${fcaiCookie.value}` },
      body: fd,
      signal: AbortSignal.timeout(20000),
    });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || j?.success === false) return { ok: false, error: j?.error || `Server returned HTTP ${res.status} (sign-in as Admin may be required).` };
    log("Custom logo synced to FCAI server branding.");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
ipcMain.handle("fcai:refresh-app", () => {
  log("Refresh requested from Settings.");
  mainWindow?.webContents.reload();
  return { ok: true };
});
ipcMain.handle("fcai:reset-config", () => {
  const restored = resetSettings();
  mainWindow?.setMenuBarVisibility(restored.showMenuBar);
  applyWindowIcon();
  buildMenu();
  log("Settings reset to defaults.");
  showConnectionScreen();
  return { ok: true, ...restored, logPath: logFile(), logoDataUrl: null };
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
