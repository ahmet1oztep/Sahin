import test from "node:test";
import assert from "node:assert/strict";
import { managementReport } from "../packages/domain/management.mjs";
test("management report supports a 5000-product synthetic catalog",()=>{
 const products=Array.from({length:5000},(_,i)=>({id:"p"+i,priceCents:100}));
 const lots=products.map(p=>({id:"l"+p.id,productId:p.id,qty:10,dateKind:"NONE",expiryDate:null}));
 const report=managementReport({products,lots,history:[],asOf:"2026-12-15"});
 assert.equal(report.length,5000);
 assert.equal(report.reduce((s,p)=>s+p.available,0),50000);
});
