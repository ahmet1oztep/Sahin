// tasks: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";
import { dailyTasks } from "../../../packages/storage/task-service.mjs";
export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
  const tasks=dailyTasks(db,{actorId:actor.id,storeId,at}).tasks;
  content='<ul class="list">'+tasks.map(x=>'<li><b>'+esc(x.kind)+'</b> · '+esc(x.targetId)+' · '+x.quantity+'</li>').join("")+'</ul>';if(!tasks.length)content+='<p>'+empty+'</p>';
 return content;
}
