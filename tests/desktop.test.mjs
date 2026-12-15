import test from "node:test";
import assert from "node:assert/strict";
import policy from "../apps/desktop/connection-policy.cjs";
import layout from "../apps/desktop/layout.cjs";

test("desktop only connects to explicitly selected HTTPS or numeric loopback origins", () => {
  assert.equal(policy.connectionOrigin("http://127.0.0.1:8781/app"), "http://127.0.0.1:8781");
  assert.equal(policy.connectionOrigin("https://market.example/app"), "https://market.example");
  for (const url of ["http://192.168.1.4:8781", "http://localhost:8781", "file:///secret", "https://a:b@example.org", "https://a.example/app?token=x", "https://a.example/customer"])
    assert.throws(() => policy.connectionOrigin(url));
  assert.equal(policy.allowedNavigation("https://market.example/app?screen=tasks", "https://market.example"), true);
  assert.equal(policy.allowedNavigation("https://market.example/api/v1/action", "https://market.example"), false);
  assert.equal(policy.allowedRequest("https://evil.example/preview-ui.js", "https://market.example"), false);
  assert.equal(policy.allowedRequest("https://market.example/preview-ui.js", "https://market.example"), true);
  assert.throws(() => policy.credentials({actor:"x",token:"short"}));
});

test("desktop viewport stays within native work area and preserves 48 DIP chrome", () => {
  for (const area of [{x:-1920,y:0,width:1920,height:1040},{x:0,y:0,width:800,height:580},{x:0,y:0,width:3840,height:2080}]) {
    const b = layout.initialBounds(area);
    assert.ok(b.x >= area.x && b.y >= area.y);
    assert.ok(b.x+b.width <= area.x+area.width && b.y+b.height <= area.y+area.height);
    const view = layout.workspaceBounds(b.width,b.height);
    assert.equal(view.y,48);
    assert.equal(view.height+view.y,b.height);
  }
});

test("appearance persists only allowlisted tokens and separates roles",async()=>{
 const {AppearanceStore,appearance}= (await import("../apps/desktop/appearance.cjs")).default;
 const fs=await import("node:fs"),os=await import("node:os"),path=await import("node:path");
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sahin-appearance-"));
 try {
  const store=new AppearanceStore(dir);
  assert.equal(store.save({role:"warehouse",design:"focus",theme:"emerald",token:"secret",address:"private"}),true);
  assert.equal(store.save({role:"manager",design:"classic",theme:"nordic"}),true);
  assert.equal(store.save({role:"warehouse",design:"invalid",theme:"emerald"}),false);
  assert.equal(appearance({role:"__proto__",design:"focus",theme:"emerald"}),null);
  const reopened=new AppearanceStore(dir);
  assert.deepEqual(reopened.get("warehouse"),{role:"warehouse",design:"focus",theme:"emerald"});
  assert.deepEqual(reopened.get("manager"),{role:"manager",design:"classic",theme:"nordic"});
  assert.equal(reopened.get("cashier"),null);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,"appearance-v1.json"),"utf8"),/secret|private|token|address/);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
