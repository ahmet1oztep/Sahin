"use strict";
// Runs only in the explicit packaged smoke mode. No real business data or credentials.
const assert = require("node:assert/strict");
const http = require("node:http");
const { workspaceBounds } = require("./layout.cjs");

async function runSmoke(win, workspace) {
  const token = "x".repeat(64), expected = "Basic " + Buffer.from("test:" + token).toString("base64");
  let formOrigin = null;
  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== expected) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Sahin staff"' });
      return res.end("Authentication required");
    }
    if(req.method==="POST") { formOrigin = req.headers.origin; req.resume(); }
    res.writeHead(200, { "Content-Type": "text/html", "Referrer-Policy": "same-origin" });
    const url=new URL(req.url,"http://localhost");
    const design=url.searchParams.get("design")==="classic"?"classic":"focus";
    const theme=url.searchParams.get("theme")==="nordic"?"nordic":"emerald";
    res.end("<!doctype html><title>Smoke</title><body data-role='warehouse' data-design='"+design+"' data-theme='"+theme+"'><p id='fixture'>Workspace</p><form method='post' action='/app?design=classic&amp;theme=nordic'><input name='probe' value='ok'><button id='submit-probe'>Send</button></form></body>");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    assert.equal(await win.webContents.executeJavaScript("typeof sahinWindow.command"), "function");
    const origin = "http://127.0.0.1:" + server.address().port;
    workspace.appearanceStore.save({role:"warehouse",design:"classic",theme:"nordic"});
    assert.equal(await workspace.connect(origin, { actor:"test", token }, "tr"), true);
    const wc = workspace.current.view.webContents;
    assert.equal(new URL(wc.getURL()).searchParams.get("design"),"classic");
    assert.equal(new URL(wc.getURL()).searchParams.get("theme"),"nordic");
    assert.equal(await wc.executeJavaScript("typeof sahinWindow"), "undefined");
    assert.equal(await wc.executeJavaScript("typeof require"), "undefined");
    assert.equal(await wc.executeJavaScript("document.getElementById('fixture').textContent"), "Workspace");
    const loaded = new Promise(resolve=>wc.once("did-finish-load",resolve));
    await wc.executeJavaScript("setTimeout(()=>document.getElementById('submit-probe').click(),0); true");
    await loaded;
    assert.equal(formOrigin,origin);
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
