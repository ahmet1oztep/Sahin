// Staff HTTP entry point: authenticate, validate request, dispatch and render.
import { body } from './http.mjs';
import { actorFromDb } from '../../packages/storage/db-helpers.mjs';
import { requirePermission } from '../../packages/domain/permissions.mjs';
import { requestOrigin,staffCredential } from './staff-auth.mjs';
import { runAction } from './staff-actions.mjs';
import { renderApp } from './ui/staff-view.mjs';
import { htmlReply } from './ui/shell.mjs';
export { htmlReply,esc,shell } from './ui/shell.mjs'; // compatibility for existing central callers
const staffCsp={"Content-Security-Policy":"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
export async function localApp(req,res,db,config,u){
 const origin=requestOrigin(req,config);
 if(!origin)return htmlReply(res,403,"Forbidden");
 const credential=staffCredential(req,config);
 if(!credential)return htmlReply(res,401,"Authentication required",{"WWW-Authenticate":'Basic realm="Sahin staff", charset="UTF-8"'});
 const actor=actorFromDb(db,credential.actorId),storeId=config.storeId;
 requirePermission(actor,"stock.read",storeId);
 const ctx={actor,storeId,recoveryPending:config.recoveryPending===true,at:new Date().toISOString(),lang:u.searchParams.get("lang")==="de"?"de":"tr",screen:u.searchParams.get("screen"),design:u.searchParams.get("design"),theme:u.searchParams.get("theme"),page:Number(u.searchParams.get("page")??1),lot:(u.searchParams.get("lot")??"").slice(0,128),q:(u.searchParams.get("q")??"").slice(0,256)};
 if(req.method==="POST"){
  if(req.headers.origin!==origin)return htmlReply(res,403,"Forbidden");
  if(!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded"))return htmlReply(res,415,"Unsupported media type");
  try{ctx.result=runAction(db,ctx,new URLSearchParams(await body(req,512*1024)));}catch(e){const code=String(e?.message??"");ctx.error=/^[A-Z0-9_]{1,80}$/.test(code)?code:"REQUEST_FAILED";return htmlReply(res,ctx.error==="FORBIDDEN"?403:400,renderApp(db,ctx),staffCsp);}
 }else if(req.method!=="GET")return htmlReply(res,405,"Method not allowed",{Allow:"GET, POST"});
 return htmlReply(res,200,renderApp(db,ctx),staffCsp);
}
