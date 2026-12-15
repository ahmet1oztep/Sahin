import { catalogFileScript } from "./catalog-file-script.mjs";
import { registerScript } from "./register-script.mjs";
// Browser-only preferences. Persist presentation tokens, never credentials or business records.
// The script runs on staff pages only. Explicit URL choices always take precedence.
export const staffUiScript = String.raw`
(() => {
  const el = document.querySelector("[data-preview-clock]");
  if (el) {
    const locale = document.documentElement.lang === "de" ? "de-DE" : "tr-TR";
    const time = new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const date = new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit",year:"numeric"});
    function tick() {
      const now = new Date();
      el.dateTime = now.toISOString();
      el.querySelector("b").textContent = time.format(now);
      el.querySelector("small").textContent = date.format(now);
    }
    tick();
    setInterval(tick,1000);
  }
  const { role, design, theme } = document.body.dataset;
  if (!["manager","warehouse","cashier"].includes(role)) return;
  const allowed = {
    design:["executive","compact","focus","industrial","classic"],
    theme:["obsidian","nordic","german","emerald","midnight","graphite"]
  };
  try {
    const key = "sahin.staff.appearance.v1." + role;
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    const url = new URL(location.href);
    let changed = false;
    for (const name of ["design","theme"]) {
      if (!url.searchParams.has(name) && allowed[name].includes(saved?.[name])) {
        url.searchParams.set(name,saved[name]);
        changed = true;
      }
    }
    if (changed) { location.replace(url.href); return; }
    if (allowed.design.includes(design) && allowed.theme.includes(theme))
      localStorage.setItem(key,JSON.stringify({design,theme}));
  } catch { /* Storage can be disabled; explicit links still work. */ }
})();
` + registerScript + catalogFileScript;
