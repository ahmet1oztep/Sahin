export const css=`
.real-photo{width:100%;height:100%;max-height:240px;object-fit:contain;padding:20px}
.no-photo{font-size:12px;color:#526052;text-align:center;padding:15px}
.feature-product .no-photo{color:#283a2c;background:#fff8e8;padding:12px;border-radius:4px}

.customer{--deal:#a72b2b;--deal-bg:#fff4e9}
.customer[data-theme=obsidian],.customer[data-theme=midnight],.customer[data-theme=german]{--deal:#ffb5a1;--deal-bg:#412b29}
.customer main{max-width:1260px;padding:18px 28px 28px}
.shop-strip{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:15px}
.store-label{display:flex;gap:10px;align-items:center}
.store-label svg{width:25px;height:25px;color:var(--accent)}
.store-label b,.store-label small{display:block}
.store-label small{font-size:11px}
.preview-label{font-size:11px;color:var(--muted);text-align:right}
.market-feature{position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);min-height:270px;border-radius:10px;background:var(--sidebar);color:#fff;box-shadow:0 12px 28px #0002}
.feature-copy{position:relative;z-index:1;padding:34px 40px;align-self:center}
.feature-kicker{font-size:11px;font-weight:800;letter-spacing:1.6px;color:#ecd8ac}
.feature-copy h1{font-size:clamp(31px,5vw,62px);line-height:1.02;letter-spacing:-2px;margin:12px 0}
.feature-copy p{max-width:400px;color:#e4eae1;font-size:14px}
.feature-link{display:inline-flex;align-items:center;gap:18px;margin-top:20px;padding:12px 16px;background:#f7edce;color:#22362c;border-radius:5px;text-decoration:none;font-weight:800;font-size:14px}
.feature-product{position:relative;display:grid;place-items:center;background:radial-gradient(ellipse at 55% 48%,#fff4ce 0,#d8b77b 46%,transparent 72%);min-height:260px}
.feature-product:before{content:"";position:absolute;inset:15px;border:1px solid #ffffff36;border-radius:50%;transform:rotate(-18deg)}
.feature-product .pack-art{width:100%;max-width:325px;height:auto;filter:drop-shadow(0 12px 13px #0003);transform:rotate(-7deg)}
.feature-label{position:absolute;top:18px;right:18px;font-size:11px;letter-spacing:.4px;text-align:right;color:#fff}
.feature-ticket{position:absolute;right:24px;bottom:20px;max-width:185px;background:#fff8e8;color:#2d332c;box-shadow:0 8px 16px #0004;padding:11px 16px;border-radius:4px;transform:rotate(3deg)}
.feature-ticket span{display:block;color:#a72b2b;font-size:15px;font-weight:850}
.feature-ticket b{display:block;font-size:33px;line-height:1.12;font-weight:900;letter-spacing:-1.4px}
.feature-ticket small{font-size:11px;color:#4e554a;display:block;margin-top:3px}
.market-offers{scroll-margin-top:120px}
.customer-bar{display:flex;align-items:end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:27px 0 13px}
.section-kicker{color:var(--accent);font-size:10px;font-weight:800;letter-spacing:1.2px}
.customer-bar h2{font-size:30px;letter-spacing:-.8px;margin:3px 0}
.customer-bar small{font-size:13px}
.customer-bar form{display:flex;gap:7px;min-width:0;width:min(100%,400px)}
.customer-bar input{background:var(--surface);border-radius:7px}
.customer-bar button{border-radius:7px}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.category-nav{display:flex;gap:7px;overflow:auto;padding:3px 1px 12px;margin-bottom:8px;scrollbar-width:thin}
.category-nav a{flex:none;display:flex;align-items:center;gap:9px;padding:10px 13px;border:1px solid var(--line);border-radius:5px;background:var(--surface);color:var(--text);text-decoration:none;font-size:13px;font-weight:700;min-height:44px}
.category-nav a small{font-size:11px;color:var(--muted)}
.category-nav a[aria-current=true]{background:var(--button);color:var(--buttontext);border-color:var(--button)}
.category-nav a[aria-current=true] small{color:inherit}
.offer-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.offer-card{display:flex;flex-direction:column;min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:9px;overflow:hidden;box-shadow:0 5px 15px #0001;transition:transform .18s,box-shadow .18s}
.offer-card:hover{transform:translateY(-3px);box-shadow:0 10px 22px #0002}
.offer-visual{position:relative;display:grid;place-items:center;overflow:hidden;min-height:155px;height:clamp(155px,17vw,218px);background:#e9ecdf}
.visual-milk{background:linear-gradient(150deg,#f0f7fa,#d6e4e9)}
.visual-yogurt{background:linear-gradient(150deg,#f2f5e5,#d8e7d4)}
.visual-chicken{background:linear-gradient(150deg,#f6eee5,#e7d5c7)}
.visual-bread{background:linear-gradient(150deg,#f9efd9,#e4ca9f)}
.pack-art{width:100%;height:100%;max-height:200px;max-width:250px;filter:drop-shadow(0 5px 5px #0002)}
.discount{position:absolute;z-index:1;left:0;top:12px;padding:7px 12px;background:#a72b2b;color:#fff;font-size:18px;font-weight:900;border-radius:0 3px 3px 0;box-shadow:0 3px 7px #0002}
.illustration{position:absolute;bottom:5px;right:7px;font-size:9px;color:#475148;background:#ffffffe0;padding:2px 4px;border-radius:2px}
.offer-body{padding:14px;display:flex;flex-direction:column;flex:1}
.product-category{font-size:10px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.65px;margin-bottom:5px}
.offer-body h2{font-size:17px;line-height:1.3;min-height:2.6em;overflow-wrap:anywhere}
.price-lockup{display:flex;align-items:end;flex-wrap:wrap;gap:9px;margin:13px 0 8px}
.price-old{display:flex;flex-direction:column;color:var(--muted);font-size:12px}
.price-old small{font-size:10px}
.price-lockup>strong{color:var(--deal);font-size:clamp(26px,3.3vw,40px);line-height:1;letter-spacing:-1.7px;font-weight:900;font-variant-numeric:tabular-nums}
.savings{font-size:12px;background:var(--deal-bg);color:var(--deal);padding:7px 9px;border-radius:4px;margin-bottom:11px}
.date-line{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:4px 7px;margin-top:auto;border-top:1px solid var(--line);padding-top:10px;font-size:11px;color:var(--muted)}
.date-line b{color:var(--text);font-size:12px;white-space:nowrap}
.market-footer{display:grid;grid-template-columns:1fr 1fr;gap:20px;border-top:1px solid var(--line);margin-top:26px;padding:18px 0}
.market-footer b{font-size:14px}
.market-footer p{font-size:12px;margin-top:5px;color:var(--muted)}
.empty-offers{grid-column:1/-1;padding:26px;border:1px dashed var(--line);text-align:center}
.empty-offers a{display:inline-block;color:var(--accent);margin-top:10px}
.customer[data-design=compact] .offer-grid{grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
.customer[data-design=compact] .market-feature{min-height:215px}
.customer[data-design=compact] .feature-copy{padding:22px 30px}
.customer[data-design=compact] .feature-product{min-height:215px}
.customer[data-design=compact] .offer-visual{height:142px}
.customer[data-design=focus] .offer-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.customer[data-design=focus] .offer-visual{height:245px}
.customer[data-design=industrial] .offer-card{border-radius:2px;border-top:3px solid var(--accent)}
.customer[data-design=industrial] .price-lockup>strong{font-family:ui-monospace,monospace}
.customer[data-design=classic] .offer-grid{grid-template-columns:1fr 1fr}
.customer[data-design=classic] .offer-card{display:grid;grid-template-columns:minmax(115px,36%) 1fr;border-radius:3px}
.customer[data-design=classic] .offer-visual{height:100%;min-height:160px}
.customer[data-design=classic] .offer-body h2{min-height:auto}
.customer[data-design=classic] .feature-copy h1{font-family:Georgia,serif}
.customer[data-design=classic] .market-feature{border-radius:2px}

@media(max-width:1000px){.customer .offer-grid,.customer[data-design=compact] .offer-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.customer[data-design=focus] .offer-grid,.customer[data-design=classic] .offer-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}

@media(max-width:680px){.customer main{padding:12px}
.shop-strip{margin-bottom:11px}
.preview-label{max-width:180px}
.market-feature{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);min-height:205px}
.feature-copy,.customer[data-design=compact] .feature-copy{padding:19px 12px 19px 17px}
.feature-kicker{font-size:9px;letter-spacing:.6px}
.feature-copy h1{font-size:clamp(25px,6vw,39px);letter-spacing:-1px;margin:9px 0}
.feature-copy p{font-size:12px;line-height:1.35}
.feature-link{font-size:12px;padding:10px;gap:6px;margin-top:12px}
.feature-product,.customer[data-design=compact] .feature-product{min-height:205px}
.feature-label{top:9px;right:8px;font-size:9px}
.feature-ticket{right:9px;bottom:13px;padding:7px 9px;max-width:132px}
.feature-ticket b{font-size:24px}
.feature-ticket span{font-size:12px}
.feature-ticket small{font-size:9px}
.feature-product .pack-art{transform:rotate(-6deg) translateY(-12px)}
.customer-bar{margin-top:18px;gap:9px}
.customer-bar h2{font-size:25px}
.customer-bar form{width:100%}
.customer .offer-grid,.customer[data-design=compact] .offer-grid,.customer[data-design=focus] .offer-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.customer[data-design=classic] .offer-grid{grid-template-columns:1fr}
.offer-visual,.customer[data-design=focus] .offer-visual,.customer[data-design=compact] .offer-visual{height:135px;min-height:110px}
.offer-body{padding:10px}
.offer-body h2{font-size:15px}
.price-lockup{gap:6px;margin:10px 0 7px}
.price-lockup>strong{font-size:28px}
.discount{font-size:15px;padding:5px 8px}
.market-footer{grid-template-columns:1fr;gap:12px}
.customer[data-design=classic] .offer-card{grid-template-columns:115px 1fr}
}
@media(prefers-reduced-motion:reduce){.offer-card{transition:none}
}

`;