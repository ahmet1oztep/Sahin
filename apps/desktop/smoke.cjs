"use strict";
// Runs only in the explicit packaged smoke mode. No real business data or credentials.
const assert = require("node:assert/strict");
const http = require("node:http");
const { workspaceBounds } = require("./layout.cjs");

async function runSmoke(win, workspace) {
  const token = "x".repeat(64), expected = "Basic " + Buffer.from("test:" + token).toString("base64");
  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== expected) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Sahin staff"' });
      return res.end("Authentication required");
    }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<!doctype html><title>Smoke</title><p id='fixture'>Workspace</p>");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    assert.equal(await win.webContents.executeJavaScript("typeof sahinWindow.command"), "function");
    const origin = "http://127.0.0.1:" + server.address().port;
    assert.equal(await workspace.connect(origin, { actor:"test", token }, "tr"), true);
    const wc = workspace.current.view.webContents;
    assert.equal(await wc.executeJavaScript("typeof sahinWindow"), "undefined");
    assert.equal(await wc.executeJavaScript("typeof require"), "undefined");
    assert.equal(await wc.executeJavaScript("document.getElementById('fixture').textContent"), "Workspace");
    win.setSize(800, 600);
    workspace.layout();
    assert.deepEqual(workspace.current.view.getBounds(), workspaceBounds(...win.getContentSize()));
    win.setSize(440, 320);
    workspace.layout();
    assert.deepEqual(workspace.current.view.getBounds(), workspaceBounds(...win.getContentSize()));
    workspace.disconnect();
    assert.equal(workspace.current, null);
  } finally {
    workspace.disconnect();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}
module.exports = { runSmoke };
