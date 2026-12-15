// Staff HTTP entry point: authenticate, validate request, dispatch and render.
import { onlineSettings, configureOnline, checkOnline } from "./online.mjs";
import { registerLookup, finishRegisterSale, returnRegisterLine } from "./register.mjs";
import { body, reply } from './http.mjs';
import { actorFromDb } from '../../packages/storage/db-helpers.mjs';
import { workbook } from "../../packages/integration/stock-xlsx.mjs";
import { catalogColumns } from "./catalog-import.mjs";
import { requirePermission } from '../../packages/domain/permissions.mjs';
import { requestOrigin,staffCredential } from './staff-auth.mjs';
import { runAction } from './staff-actions.mjs';
import { renderApp } from './ui/staff-view.mjs';
import { changeOwnPassword,managePersonnel,listPersonnel,mayManage } from "./personnel.mjs";
import { passwordScreen } from "./ui/personnel.mjs";
import { htmlReply, shell } from './ui/shell.mjs';
export { htmlReply,esc,shell } from './ui/shell.mjs'; // compatibility for existing central callers
// A form must send the exact same origin on POST. no-referrer would turn it into null in Chromium.
const staffCsp={"Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
export async function localApp(req,res,db,config,u,dir){
 const origin=requestOrigin(req,config);
 if(!origin)return htmlReply(res,403,"Forbidden");
 const credential=staffCredential(req,config);
 if(!credential)return htmlReply(res,401,"Authentication required",{"WWW-Authenticate":'Basic realm="Sahin staff", charset="UTF-8"'});
 const actor=actorFromDb(db,credential.actorId),storeId=config.storeId;
 requirePermission(actor,"stock.read",storeId);
 const ctx={actor,storeId,personnelEnabled:!!dir,recoveryPending:config.recoveryPending===true,at:new Date().toISOString(),lang:u.searchParams.get("lang")==="de"?"de":"tr",screen:u.searchParams.get("screen"),design:u.searchParams.get("design"),theme:u.searchParams.get("theme"),page:Number(u.searchParams.get("page")??1),lot:(u.searchParams.get("lot")??"").slice(0,128),q:(u.searchParams.get("q")??"").slice(0,256)};
 if(dir&&mayManage(actor,storeId))ctx.personnel=listPersonnel(db,config,ctx);
 ctx.registerEnabled=config.register===true;
 if(dir)ctx.online=onlineSettings(config);
 ctx.staffDisplay=Object.fromEntries((config.credentials??[]).map(c=>[c.actorId,c.displayName??c.actorId]));
 const activation=!!credential.activationUntil||!!dir&&credential.password?.kind!=="pin";
 if(req.method==="POST"){
  if(req.headers.origin!==origin){
   const de=ctx.lang==="de",title=de?"Anfrage abgelehnt":"İşlem reddedildi";
   return htmlReply(res,403,shell({lang:ctx.lang,title,at:ctx.at,content:`<p class="notice bad">${de?"Die Herkunft der Anfrage konnte nicht bestätigt werden. Es wurden keine Änderungen gespeichert.":"İşlemin güvenlik doğrulaması başarısız oldu. Hiçbir değişiklik kaydedilmedi."} (REQUEST_ORIGIN)</p><a class="tile" href="/app?lang=${ctx.lang}">${de?"Zurück zum Arbeitsplatz":"Çalışma ekranına dön"}</a>`}),staffCsp);
  }
  if(!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded"))return htmlReply(res,415,"Unsupported media type");
  try{
   const form=new URLSearchParams(await body(req,512*1024)),action=form.get("action");
   if(!(config.credentials??[]).includes(credential))throw Error("FORBIDDEN");
   requirePermission(actorFromDb(db,credential.actorId),"stock.read",storeId);
   ctx.actor=actorFromDb(db,credential.actorId);
   if(action==="password.change"){changeOwnPassword(db,dir,config,ctx,form.get("password"),form.get("confirm"));return htmlReply(res,200,passwordScreen(ctx,true),staffCsp);}
   if(activation)throw Error("PASSWORD_CHANGE_REQUIRED");
   if(action==="personnel.manage"){ctx.result=managePersonnel(db,dir,config,ctx,{action:form.get("operation"),actorId:form.get("actorId"),name:form.get("name"),role:form.get("role"),pin:form.get("pin")});ctx.personnel=listPersonnel(db,config,ctx);}
   else if(action==="online.save"||action==="online.disable"){ctx.result=configureOnline(dir,config,ctx,form);ctx.online=onlineSettings(config);}
   else if(action==="online.test"){if(!dir)throw Error("FORBIDDEN");ctx.result=await checkOnline(config,ctx);}
   else if(action==="register.sale")ctx.result=finishRegisterSale(db,ctx,form);
   else if(action==="register.return")ctx.result=returnRegisterLine(db,ctx,form);
   else ctx.result=runAction(db,ctx,form);
  }catch(e){const code=String(e?.message??"");ctx.error=/^[A-Z0-9_]{1,80}$/.test(code)?code:"REQUEST_FAILED";return htmlReply(res,ctx.error==="FORBIDDEN"?403:400,activation?passwordScreen(ctx,false,ctx.error):renderApp(db,ctx),staffCsp);}
 }else if(req.method!=="GET")return htmlReply(res,405,"Method not allowed",{Allow:"GET, POST"});
 if(req.method==="GET"&&u.searchParams.has("catalogTemplate")){
  if(activation)throw Error("FORBIDDEN");
  requirePermission(actor,"settings.manage",storeId);
  const template=workbook([Object.values(catalogColumns),["sample-milk","2000000000015","Milch / Süt","1,29","0,80","7","Molkerei / Süt ürünleri","","","NONE","",""]]);
  res.writeHead(200,{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="Sahin-Urun-Aktarim.xlsx"',"Content-Length":template.length,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
  return res.end(template);
 }
 if(req.method==="GET"&&u.searchParams.has("registerLookup")){
  if(activation)throw Error("FORBIDDEN");
  return reply(res,200,registerLookup(db,ctx,u.searchParams.get("registerLookup")));
 }
 return htmlReply(res,200,activation?passwordScreen(ctx,false):renderApp(db,ctx),staffCsp);
}
