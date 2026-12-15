// Shared real-workspace presentation. No data access or mutations.
export const css=`
*{box-sizing:border-box}
body{margin:0;background:#101820;color:#edf3f8;font:15px system-ui,sans-serif}
body[data-role=warehouse]{background:radial-gradient(ellipse at 10% 0,#25453b,#101820 65%)}
body[data-role=cashier]{background:#13243b}
header{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:#19262f;border-bottom:1px solid #43515b;padding:12px 20px}
.brand{display:flex;align-items:center;gap:10px;font-size:20px;letter-spacing:2px;font-weight:800}
.brand-logo{width:44px;height:44px}
.meta{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12px}
.meta a{padding:9px;border:1px solid #65736d;border-radius:7px;color:#fff;text-decoration:none}
main{max-width:1260px;margin:auto;padding:20px}
h1{font-size:26px;margin:0 0 14px}
h2{font-size:20px;margin:0 0 12px}
h3{font-size:16px}
small,.muted{color:#b2c4cf}
p{line-height:1.5}
.panel,.tile{background:#21303bda;border:1px solid #43515b;border-radius:14px;padding:16px;box-shadow:0 8px 24px #0003}
.panel{margin:14px 0}
.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.tile{display:grid;align-content:center;justify-items:center;min-height:110px;color:#edf3f8;text-decoration:none;font-size:18px;font-weight:700;text-align:center}
.tile[aria-current=true]{border:2px solid #e1bd73;box-shadow:0 0 0 2px #e1bd7344,0 8px 24px #0004}
.table-wrap{overflow:auto}
table{width:100%;border-collapse:collapse}
td,th{padding:11px 8px;text-align:left;border-bottom:1px solid #43515b;vertical-align:top}
th{color:#b2c4cf;font-size:12px}
details{margin:5px 0}
summary{cursor:pointer;color:#e1bd73;padding:8px 0}
form{display:flex;flex-wrap:wrap;gap:9px;align-items:end;margin:10px 0}
label{display:grid;gap:5px;font-size:12px;min-width:0}
textarea{background:#101820;color:#edf3f8;border:1px solid #65736d;border-radius:8px;padding:9px;width:min(100%,460px);font:14px monospace;resize:vertical}
.receipt{border-top:1px solid #43515b;padding:10px 0}
input,select,button{font:inherit;min-height:44px;border-radius:8px;padding:9px;color:#edf3f8;background:#101820;border:1px solid #65736d;max-width:100%}
button{background:#e1bd73;color:#211a10;font-weight:750;border:0;cursor:pointer}
input[type=checkbox]{min-height:20px;width:20px}
input[type=number]{width:100px}
input[type=search]{width:min(100%,320px)}
a{color:#e1bd73}
.notice{padding:12px;border:1px solid #e1bd73;border-radius:8px}
.bad{border-color:#ef8d88}
.list{list-style:none;margin:0;padding:0}
.list li{padding:12px 0;border-bottom:1px solid #43515b}
.stats{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}
.stats div{padding:12px 18px;border:1px solid #43515b;border-radius:9px;flex:1}
.stats b{display:block;font-size:25px;color:#e1bd73}
a:focus-visible,input:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #e1bd73;outline-offset:2px}
@media(max-width:700px){main{padding:12px}
.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
.tile{min-height:95px;font-size:16px}
td,th{font-size:13px}
.panel{padding:12px}
header{padding:10px}
}
`;
export const productionStyles=`
body,body[data-role=cashier]{background:var(--bg);color:var(--text)}
body[data-role=warehouse]{background:radial-gradient(ellipse at 10% 0,color-mix(in srgb,var(--accent) 18%,var(--bg)),var(--bg) 65%)}
header{background:var(--surface);border-color:var(--line);z-index:50}
.panel,.tile,.stats div{background:var(--surface);border-color:var(--line);color:var(--text)}
.tile{position:relative;gap:10px;min-height:90px}
.tile svg{width:28px;height:28px;color:var(--accent)}
.tile[aria-current=true]{border:2px solid var(--accent);background:color-mix(in srgb,var(--accent) 14%,var(--surface));box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 22%,transparent),0 8px 24px #0003}
.tile[aria-current=true]:after{content:"✓";position:absolute;right:10px;top:6px;color:var(--accent)}
.tile:hover{border-color:var(--accent)}
.meta>span,small,.muted,th{color:var(--muted)}
.meta>a,td,th,.receipt,.list li{border-color:var(--line)}
.meta>a{color:var(--text)}
input,textarea,select{background:var(--bg);color:var(--text);border-color:var(--line)}
button{background:var(--button);color:var(--buttontext)}
summary,a,.stats b{color:var(--accent)}
.notice{background:var(--subtle);border-color:var(--accent)}
.notice.bad{border-color:#ef8d88}
a:focus-visible,input:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible{outline-color:var(--accent)}
.meta .fan{margin:0}
.meta .fan-trigger{padding:0}
body[data-role=manager] .tiles{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))}
body[data-role=warehouse] .tile,body[data-role=warehouse] .panel{background:color-mix(in srgb,var(--surface) 78%,transparent);backdrop-filter:blur(14px);box-shadow:0 8px 24px #0003,inset 0 1px 0 #ffffff20}
body[data-role=warehouse] .tile{min-height:122px}
body[data-role=cashier] input[type=search]{font-size:20px;min-height:56px}
body[data-design=compact] .tile{min-height:62px;font-size:14px;gap:4px}
body[data-design=compact] .tile svg{width:20px;height:20px}
body[data-design=compact] td,body[data-design=compact] th{padding:7px;font-size:13px}
body[data-design=focus] main{max-width:980px}
body[data-design=focus] .tile{min-height:132px}
body[data-design=industrial] :is(.tile,.panel){border-radius:3px;border-top:3px solid var(--accent)}
body[data-design=classic] :is(.tile,.panel){border-radius:2px;box-shadow:none}
body[data-design=classic] .tile{min-height:48px;display:flex;justify-content:center;align-items:center;gap:8px;font-size:14px}
body[data-design=classic] .tile svg{width:18px;height:18px}
@media(max-width:700px){body[data-role=manager] .tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
body[data-role=warehouse] .tile{min-height:105px}
.meta{width:100%;justify-content:space-between}
.tile{font-size:15px}
.tile svg{width:24px;height:24px}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}
}

`;

export const decisionStyles = `
.decision-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:14px; }
.decision-card { background:var(--surface); border:1px solid var(--line); border-radius:12px; padding:18px; display:flex; flex-direction:column; gap:9px; }
.decision-card strong { font-size:clamp(24px,3vw,35px); color:var(--text); font-variant-numeric:tabular-nums; }
.decision-card p { color:var(--muted); margin:0; line-height:1.5; flex:1; }
.decision-link { display:inline-flex; width:fit-content; min-height:42px; align-items:center; padding:8px 12px; border-radius:7px; background:var(--subtle); color:var(--text); border:1px solid var(--line); text-decoration:none; font-weight:600; }
.decision-list { display:grid; gap:9px; }
.decision-list article { display:flex; justify-content:space-between; gap:15px; align-items:center; padding:14px; border:1px solid var(--line); border-radius:9px; background:var(--surface); }
.decision-list article div { display:flex; flex-direction:column; gap:6px; }
.decision-list article div:last-child { align-items:flex-end; text-align:right; }
@media(max-width:560px) { .decision-grid { grid-template-columns:1fr; } .decision-list article { align-items:flex-start; } }
`;

// Narrow desktop windows and touch-sized screens share the same responsive layout.
export const viewportStyles = `
main { width:100%; min-width:0; }
.panel,.decision-card,.tile,.stats div { min-width:0; overflow-wrap:anywhere; }
.table-wrap { max-width:100%; overscroll-behavior-inline:contain; }
form { max-width:100%; }
form label { max-width:100%; }
@media (max-width:440px) { main { padding:8px; } .tiles, body[data-role=manager] .tiles { grid-template-columns:repeat(2,minmax(0,1fr)); } .tile { padding:8px; } .stats div { flex-basis:100%; } .meta { gap:6px; } .decision-list article { flex-wrap:wrap; } .decision-list article div:last-child { align-items:flex-start; text-align:left; } }
`;

// Scan-first stock entry, with touch-sized targets.
export const scanStyles = `
.scan-field { flex:1 1 240px; max-width:480px; font-size:13px; font-weight:600; }
.scan-field input[type=search] { width:100%; min-height:50px; font-size:17px; }
.scan-field + button { min-height:50px; min-width:90px; }
@media(max-width:440px) { .scan-field { max-width:none; } .scan-field + button { width:100%; } }
`;

// Priority queue: short action rows above the financial summary.
export const priorityStyles = `
.priority-queue { display:grid; gap:8px; list-style:none; padding:0; margin:0 0 22px; }
.priority-queue li { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px; border:1px solid var(--line); border-inline-start:4px solid var(--accent); background:var(--surface); border-radius:9px; }
.priority-queue li.priority-critical { border-inline-start-color:#ef8d88; }
.priority-queue li.priority-routine { border-inline-start-color:var(--muted); }
.priority-queue li div { display:grid; gap:5px; min-width:0; }
.priority-queue a { flex-shrink:0; }
@media(max-width:440px) { .priority-queue li { padding:10px; } }
`;
