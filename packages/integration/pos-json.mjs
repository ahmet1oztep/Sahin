// Vendor-neutral document contract; source/actor are bound by the trusted host.
// No payment card, customer identity or fiscal receipt data is retained.
export function adaptPosDocument(document,context){
 if(!document||typeof document!=="object"||Array.isArray(document))throw Error("INVALID_DOCUMENT");
 if(["open","cancelled"].includes(document.status))return {ignored:true,reason:"not_finalized"};
 if(document.status!=="finalized"||!["sale","return"].includes(document.kind)||!Array.isArray(document.lines))throw Error("INVALID_DOCUMENT");
 if(!context||typeof context!=="object")throw Error("TRUSTED_CONTEXT_REQUIRED");
 return {ignored:false,event:{actorId:context.actorId,storeId:context.storeId,sourceId:context.sourceId,at:context.at,
  sequence:document.sequence??null,externalId:document.id,occurredAt:document.occurredAt,kind:document.kind,
  lines:document.lines.map(l=>document.kind==="sale"?{lineRef:l.id,quantity:l.quantity,barcode:l.barcode,codeKind:l.codeKind,batchCode:l.batchCode,grossLineCents:l.grossLineCents,discountLineCents:l.discountLineCents}:{lineRef:l.id,quantity:l.quantity,originalExternalId:l.originalDocumentId,originalLineRef:l.originalLineId,batchCode:l.batchCode,grossLineCents:l.grossLineCents,discountLineCents:l.discountLineCents})}};
}
