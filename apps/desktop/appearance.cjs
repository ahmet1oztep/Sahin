"use strict";
// Only validated appearance tokens cross the isolated workspace boundary.
// No server address, staff ID, credential, URL or inventory is persisted.
const fs = require("node:fs");
const path = require("node:path");
const roles = ["manager","warehouse","cashier"];
const designs = ["executive","compact","focus","industrial","classic"];
const themes = ["obsidian","nordic","german","emerald","midnight","graphite"];

function appearance(value) {
  if (!value || !roles.includes(value.role) ||
      !designs.includes(value.design) || !themes.includes(value.theme)) return null;
  return { role:value.role, design:value.design, theme:value.theme };
}

class AppearanceStore {
  constructor(directory) {
    this.file = path.join(directory,"appearance-v1.json");
    this.values = {};
    try {
      if (fs.statSync(this.file).size > 4096) return;
      const raw = JSON.parse(fs.readFileSync(this.file,"utf8"));
      for (const role of roles) {
        const value = appearance(raw[role]);
        if (value && value.role === role) this.values[role] = value;
      }
    } catch { /* Optional settings; never prevent work. */ }
  }
  get(role) { return roles.includes(role) ? this.values[role] ?? null : null; }
  save(input) {
    const value = appearance(input);
    if (!value) return false;
    const prior = this.get(value.role);
    if (prior?.design === value.design && prior?.theme === value.theme) return true;
    this.values[value.role] = value;
    const temp = this.file + "." + require("node:crypto").randomUUID() + ".tmp";
    try {
      fs.mkdirSync(path.dirname(this.file),{recursive:true});
      fs.writeFileSync(temp,JSON.stringify(this.values),{flag:"wx",mode:0o600});
      fs.renameSync(temp,this.file);
    } catch { /* Keep in-memory values if the disk is unavailable. */ }
    finally { try { fs.rmSync(temp,{force:true}); } catch {} }
    return true;
  }
}

async function readAppearance(wc) {
  if (wc.isDestroyed()) return null;
  try {
    return appearance(await wc.executeJavaScript(
      "(()=>{const {role,design,theme}=document.body.dataset;return {role,design,theme};})()"));
  } catch { return null; }
}

module.exports = { appearance, AppearanceStore, readAppearance };
