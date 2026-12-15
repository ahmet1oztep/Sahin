import { adaptPosDocument } from "../integration/pos-json.mjs";
import { ingestPosEvent } from "./pos-service.mjs";
export function importPosDocument(db,document,trustedContext){
 const result=adaptPosDocument(document,trustedContext);
 if(result.ignored)return result;
 return ingestPosEvent(db,result.event);
}
