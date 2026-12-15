// counts: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";
import { countReviewQueue } from "../../../packages/storage/count-service.mjs";
export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
  const counts=countReviewQueue(db,{actorId:actor.id,storeId});
  content=table([t("Parti","Charge"),t("Kayıt / sayım","Soll / Ist"),t("İşlem","Aktion")],counts.map(c=>'<tr><td>'+esc(c.lot_id)+'<br>'+esc(c.location_code??c.scope_kind)+'</td><td>'+c.recorded_qty+' / '+c.physical_qty+'</td><td>'+(c.stale?'<p>'+t("Yeniden sayım gerekli","Neu zählen")+'</p>':form("count.decide",{countId:c.id,decision:"approved",reasonCode:"count_difference"},"",t("Farkı onayla","Differenz freigeben")))+form("count.decide",{countId:c.id,decision:"rejected",reasonCode:"recount_required"},"",t("Yeniden sayım iste","Neu zählen lassen"))+'</td></tr>'));if(!counts.length)content+='<p>'+empty+'</p>';
 return content;
}
