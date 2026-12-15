"use strict";
const { randomUUID } = require("node:crypto");
const { WebContentsView, session } = require("electron");
const { allowedRequest, allowedNavigation } = require("./connection-policy.cjs");
const { workspaceBounds } = require("./layout.cjs");
const { readAppearance } = require("./appearance.cjs");

/**
 * Untrusted server content is isolated from the local window controls. Each
 * connection gets a new in-memory session; no Electron bridge is injected.
 */
class Workspace {
  constructor(host, notify, appearanceStore = null) {
    this.appearanceStore = appearanceStore;
    this.host = host;
    this.notify = notify;
    this.current = null;
    this.visible = false;
  }

  layout() {
    if (!this.current || this.host.isDestroyed()) return;
    const [width, height] = this.host.getContentSize();
    this.current.view.setBounds(workspaceBounds(width, height));
  }

  show(visible) {
    this.visible = !!visible && !!this.current;
    if (this.current) this.current.view.setVisible(this.visible);
    this.layout();
  }

  async connect(origin, auth, lang) {
    this.disconnect();
    const isolated = session.fromPartition("sahin-" + randomUUID());
    const view = new WebContentsView({ webPreferences: {
      session: isolated, sandbox: true, contextIsolation: true,
      nodeIntegration: false, webviewTag: false, devTools: false
    }});
    const wc = view.webContents;
    const entry = { view, origin, auth, session: isolated, failedAuth: false, challenges: 0, initial: true };
    this.current = entry;
    isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    isolated.setPermissionCheckHandler(() => false);
    isolated.webRequest.onBeforeRequest((details, callback) =>
      callback({ cancel: !allowedRequest(details.url, origin) }));
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    const guard = (event, url) => {
      if (!allowedNavigation(url, origin)) event.preventDefault();
    };
    wc.on("will-navigate", guard);
    wc.on("will-redirect", guard);
    wc.on("login", (event, details, info, callback) => {
      event.preventDefault();
      if (this.current !== entry || info.isProxy || info.scheme.toLowerCase() !== "basic" ||
          info.realm !== "Sahin staff" || !allowedNavigation(details.url, origin) ||
          !entry.auth || entry.challenges++ >= 1) {
        entry.failedAuth = true;
        callback();
        return;
      }
      callback(entry.auth.actor, entry.auth.token);
      // Chromium owns the session auth cache. Do not retain the token in JS.
      entry.auth = null;
    });
    wc.on("render-process-gone", () => {
      if (this.current === entry) {
        this.disconnect();
        this.notify("CONTENT_FAILED");
      }
    });
    wc.on("did-finish-load", async () => {
      if (entry.initial || this.current !== entry || !this.appearanceStore ||
          !allowedNavigation(wc.getURL(), origin)) return;
      const value = await readAppearance(wc);
      if (this.current === entry && value && allowedNavigation(wc.getURL(), origin))
        this.appearanceStore.save(value);
    });
    this.host.contentView.addChildView(view);
    view.setVisible(false);
    this.layout();
    try {
      await wc.loadURL(origin + "/app?lang=" + (lang === "de" ? "de" : "tr"));
      if (this.current !== entry) return false;
      if (entry.failedAuth) throw Error("AUTH_FAILED");
      if (this.appearanceStore) {
        const initial = await readAppearance(wc);
        if (this.current !== entry) return false;
        const saved = initial && this.appearanceStore.get(initial.role);
        if (saved && (saved.design !== initial.design || saved.theme !== initial.theme)) {
          const url = new URL(wc.getURL());
          if (allowedNavigation(url.href, origin)) {
            url.searchParams.set("design",saved.design);
            url.searchParams.set("theme",saved.theme);
            await wc.loadURL(url.href);
          }
        }
        if (this.current !== entry) return false;
        if (entry.failedAuth) throw Error("AUTH_FAILED");
        const current = await readAppearance(wc);
        if (this.current !== entry) return false;
        if (current) this.appearanceStore.save(current);
      }
      entry.initial = false;
      this.show(true);
      return true;
    } catch (error) {
      if (this.current === entry) this.disconnect();
      throw error;
    }
  }

  reload() {
    if (this.current && !this.current.view.webContents.isDestroyed())
      this.current.view.webContents.reload();
  }

  disconnect() {
    const entry = this.current;
    this.current = null;
    this.visible = false;
    if (!entry) return;
    entry.auth = null;
    if (!this.host.isDestroyed()) this.host.contentView.removeChildView(entry.view);
    if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close();
    void entry.session.clearAuthCache().catch(() => {});
    void entry.session.clearStorageData().catch(() => {});
  }
}

module.exports = { Workspace };
