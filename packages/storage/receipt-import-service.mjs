// Preview is read-only. Commit rechecks the exact bytes, mapping and product matches.
import { createHash } from "node:crypto";
import { actorFromDb, transaction } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { previewReceiptCsv } from "../integration/receipt-csv.mjs";
import { createReceiptDraftInTransaction } from "./receipt-drafts.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex");
export function previewReceiptImport(db,r){
 requirePermission(actorFromDb(db,r.actorId),"stock.receive",r.storeId);
 if(typeof r.raw!=="string")throw Error("INVALID_FILE");
 if(!db.prepare("SELECT id FROM suppliers WHERE id=?").get(r.supplierId))throw Error("UNKNOWN_SUPPLIER");
 const products=db.prepare("SELECT p.id,p.gtin,p.internal_code,r.product_id profile,r.units_per_case,r.date_kind,r.case_gtin,r.last_cost_cents,r.vat_basis_points FROM products p LEFT JOIN receiving_profiles r ON r.product_id=p.id").all().map(p=>({id:p.id,gtin:p.gtin,internalCode:p.internal_code,profileReady:p.profile!=null,unitsPerCase:p.units_per_case,profile:[p.date_kind,p.case_gtin,p.last_cost_cents,p.vat_basis_points]}));
 const result=previewReceiptCsv(r.raw,products,r.options??{});
 const sourceHash=hash(r.raw);
 const token=hash(JSON.stringify([r.storeId,r.supplierId,r.externalRef,sourceHash,result.mapping,result.codeKind,result.rows]));
 return {...result,sourceHash,token};
}
export function importReceiptCsv(db,r){
 if(r.confirmed!==true)throw Error("CONFIRMATION_REQUIRED");
 return transaction(db,()=>{
 const p=previewReceiptImport(db,r);
 if(!p.canImport||r.token!==p.token)throw Error("IMPORT_REVIEW_REQUIRED");
 return createReceiptDraftInTransaction(db,{actorId:r.actorId,storeId:r.storeId,supplierId:r.supplierId,externalRef:r.externalRef,at:r.at,
  lines:p.rows.map(x=>({productId:x.productId,quantity:x.quantity})),
  importEvidence:{sourceHash:p.sourceHash,mapping:{...p.mapping,codeKind:p.codeKind},rowCount:p.rows.length}});
 });
}
