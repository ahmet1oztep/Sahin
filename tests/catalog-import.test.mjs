import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {provision} from "../apps/runtime/setup.mjs";
import {openDatabase} from "../apps/runtime/database.mjs";
import {previewCatalogImport,applyCatalogImport} from "../apps/runtime/catalog-import.mjs";
import {localServer} from "../apps/runtime/local-server.mjs";

test("catalog preview and commit preserve keys, validate shelf stock, and reject stale and duplicate imports",async()=>{
 const root=mkdtempSync(join(tmpdir(),"sahin-catalog-")),dir=join(root,"data");
 let db,server;
 try{
  provision("local",dir,{store:{id:"shop",name:"Shop"},ownerName:"Owner",ownerPin:"012345",locations:[{code:"S1",kind:"shelf"}]});
  db=openDatabase(join(dir,"local.sqlite"),"local");
  const config=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
  const ctx={storeId:"shop",actor:{id:"owner",active:true,role:"owner",storeIds:["shop"]},at:"2026-12-16T10:00:00.000Z"};
  const header="Ürün kodu;Barkod;Ürün adı;Satış fiyatı;Alış fiyatı;KDV %;Kategori;Stok;Parti;Tarih türü;Son tarih;Raf";
  const raw=header+"\nwater;0036000291452;Su;0,99;0,50;7;İçecek;7;B12;NONE;;S1";
  const preview=previewCatalogImport(db,ctx,raw);
  assert.ok(preview.token);
  assert.equal(preview.rows[0].barcode,"0036000291452");
  assert.equal(previewCatalogImport(db,ctx,raw.replace("B12","")).token,null);
  assert.equal(previewCatalogImport(db,ctx,raw+"\n"+raw.split("\n")[1]).token,null);
  const saved=applyCatalogImport(db,ctx,raw,preview.mapping,preview.token);
  assert.deepEqual(saved.catalogSummary,{added:1,updated:0,opening:1,skipped:0});
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,7);
  assert.equal(db.prepare("SELECT qty FROM lot_locations").get().qty,7);
  assert.equal(db.prepare("SELECT name FROM catalog_categories").get().name,"İçecek");
  assert.equal(db.prepare("SELECT gtin FROM products").get().gtin,"00036000291452");
  assert.throws(()=>applyCatalogImport(db,ctx,raw,preview.mapping,preview.token),/CATALOG_CHANGED/);
  const edited=header+"\nwater;0036000291452;Maden suyu;1,50;;;;;;NONE;;";
  const updated=previewCatalogImport(db,ctx,edited);
  assert.ok(updated.token);
  assert.deepEqual(applyCatalogImport(db,ctx,edited,updated.mapping,updated.token).catalogSummary,{added:0,updated:1,opening:0,skipped:0});
  assert.equal(db.prepare("SELECT price_cents FROM products").get().price_cents,150);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,7);
  server=localServer(db,config,dir);
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const origin="http://127.0.0.1:"+server.address().port;
  const headers={authorization:"Basic "+Buffer.from("Owner:012345").toString("base64")};
  const master=await fetch(origin+"/app?screen=master",{headers});
  assert.match(await master.text(),/Excel şablonunu indir/);
  const book=await fetch(origin+"/app?catalogTemplate=1",{headers});
  assert.match(book.headers.get("content-disposition"),/Sahin-Urun-Aktarim.xlsx/);
  assert.equal(Buffer.from(await book.arrayBuffer()).subarray(0,4).toString("hex"),"504b0304");
 }finally{if(server)await new Promise(r=>server.close(r));db?.close();rmSync(root,{recursive:true,force:true});}
});
