// Presentation only. Keep the five layouts and six themes independent of permissions.
export const polishStyles = `
body { font-family:"Segoe UI",system-ui,sans-serif; line-height:1.45; }
header .brand-logo { object-fit:contain; border-radius:10px; }
header .brand { font-size:18px; }
header .brand-copy { display:grid; gap:1px; }
header .brand-copy small { font-size:9px; letter-spacing:1.2px; font-weight:600; }
.meta > .store-name { max-width:26ch; overflow-wrap:anywhere; font-weight:650; }
main { max-width:1440px; padding:clamp(10px,2vw,24px); }
main > h1 { font-size:clamp(21px,2.4vw,28px); letter-spacing:-.5px; }
.panel { padding:clamp(12px,2vw,22px); }
.panel > h2 { display:flex; align-items:center; gap:9px; padding-bottom:12px; border-bottom:1px solid var(--line); }
.panel > h2 svg { width:23px; height:23px; color:var(--accent); }
.tile { transition:background .16s,border-color .16s,box-shadow .16s; }
.tile span { overflow-wrap:anywhere; }
body[data-role=manager] .tiles { grid-template-columns:repeat(auto-fit,minmax(110px,1fr)); gap:8px; }
body[data-role=manager] .tile { min-height:68px; padding:9px 7px; font-size:13px; gap:5px; }
body[data-role=manager] .tile svg { width:22px; height:22px; }
body[data-role=warehouse] .tile { min-height:104px; }
body[data-design=focus][data-role=warehouse] .tile { min-height:132px; }
body[data-design=compact] .tile,body[data-design=classic] .tile { min-height:54px; }
body[data-design=classic] .tile { box-shadow:none; border-radius:2px; }
.detail-summary { margin:12px 0; border:1px solid var(--line); border-radius:8px; padding:0 12px; background:var(--surface); }
.detail-summary summary { font-size:13px; font-weight:650; }
.table-wrap { border:1px solid var(--line); border-radius:9px; }
.table-wrap th { background:var(--subtle); font-weight:650; }
.table-wrap tbody tr:hover { background:color-mix(in srgb,var(--accent) 5%,var(--surface)); }
.priority-queue li { min-height:60px; }
.page-nav { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:10px; padding:12px 0 0; }
.decision-grid { grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr)); }
@media(max-width:700px) {
  header { position:relative; }
  .meta { justify-content:flex-end; }
  .meta > .store-name { flex:1 1 100%; max-width:none; }
  body[data-role=manager] .tiles { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .header-tools { flex-wrap:wrap; max-width:100%; }
}
@media(max-width:370px) {
  body[data-role=manager] .tiles { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .preview-clock { border:0; padding:0; }
  .header-tools { gap:4px; }
}
@media(prefers-reduced-motion:reduce) { .tile { transition:none; } }
`;
