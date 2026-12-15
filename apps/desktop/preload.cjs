"use strict";
// Exposed only to the bundled local shell, never to the staff web workspace.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("sahinWindow", Object.freeze({
  connect: value => ipcRenderer.invoke("sahin:connect", value),
  command: action => ipcRenderer.invoke("sahin:window", action),
  onState: callback => {
    ipcRenderer.on("sahin:state", (_event, state) => callback(state));
  }
}));
