"use strict";
const { app, BrowserWindow, ipcMain, Menu, screen } = require("electron");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { initialBounds } = require("./layout.cjs");
const { connectionOrigin, credentials } = require("./connection-policy.cjs");
const { Workspace } = require("./workspace.cjs");
const { AppearanceStore } = require("./appearance.cjs");

const smoke = process.argv.includes("--smoke-test");
const nativeFrame = process.argv.includes("--native-frame");
const shellPath = join(__dirname, "shell.html");
const shellUrl = pathToFileURL(shellPath).href;
let win, workspace, connecting = false, status = "DISCONNECTED";
if (smoke) {
  app.setPath("userData", require("node:fs").mkdtempSync(join(require("node:os").tmpdir(), "sahin-ui-")));
  app.disableHardwareAcceleration();
}

function state() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("sahin:state", {
    maximized: win.isMaximized(), nativeFrame, status,
    connected: !!workspace?.current && workspace.visible,
    quickOrigin: /^--quick-origin=http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(process.argv.find(x=>x.startsWith("--quick-origin="))??"") ? process.argv.find(x=>x.startsWith("--quick-origin=")).slice(15) : null
  });
}

function trusted(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === shellUrl;
}

function createWindow() {
  const workArea = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    ...initialBounds(workArea),
    minWidth: Math.min(400, workArea.width),
    minHeight: Math.min(300, workArea.height),
    title: "Şahin", icon: join(__dirname,"sahin.ico"), frame: nativeFrame, resizable: true,
    maximizable: true, minimizable: true, show: false,
    backgroundColor: "#101820", autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.cjs"), contextIsolation: true,
      sandbox: true, nodeIntegration: false, webviewTag: false, devTools: false
    }
  });
  workspace = new Workspace(win, error => { status = error; state(); }, new AppearanceStore(app.getPath("userData")));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  win.webContents.session.setPermissionCheckHandler(() => false);
  win.on("resize", () => workspace.layout());
  for (const event of ["maximize", "unmaximize", "restore", "minimize"])
    win.on(event, state);
  win.on("close", () => workspace.disconnect());
  win.on("closed", () => { workspace = null; win = null; });
  win.webContents.on("did-finish-load", state);
  win.once("ready-to-show", () => {
    if (!smoke) { win.maximize(); win.show(); workspace.layout(); state(); }
  });
  return win.loadFile(shellPath);
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  ipcMain.handle("sahin:connect", async (event, value) => {
    if (!trusted(event) || connecting) return false;
    connecting = true;
    try {
      const origin = connectionOrigin(value?.address);
      const auth = credentials(value);
      status = "CONNECTING";
      state();
      const connected = await workspace.connect(origin, auth, value.lang);
      status = connected ? "CONNECTED" : "DISCONNECTED";
      return connected;
    } catch (error) {
      status = ["INVALID_ADDRESS", "HTTPS_REQUIRED", "INVALID_CREDENTIALS", "AUTH_FAILED"].includes(error.message)
        ? error.message : "CONNECTION_FAILED";
      return false;
    } finally { connecting = false; state(); }
  });
  ipcMain.handle("sahin:window", (event, action) => {
    if (!trusted(event)) return false;
    switch (action) {
      case "minimize": win.minimize(); break;
      case "maximize": win.isMaximized() ? win.unmaximize() : win.maximize(); break;
      case "close": win.close(); break;
      case "reload": workspace.reload(); break;
      case "disconnect": workspace.disconnect(); status = "DISCONNECTED"; state(); break;
      default: return false;
    }
    return true;
  });
  await createWindow();
  if (smoke) {
    try {
      await require("./smoke.cjs").runSmoke(win, workspace);
      console.log("SAHIN_DESKTOP_SMOKE_OK");
      app.exit(0);
    } catch (error) {
      console.error("SAHIN_DESKTOP_SMOKE_FAILED", error.message);
      app.exit(1);
    }
  }
}).catch(error => { console.error("DESKTOP_START_FAILED", error.message); app.exit(1); });
app.on("window-all-closed", () => app.quit());
