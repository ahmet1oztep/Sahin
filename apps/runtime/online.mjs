import {randomUUID} from "node:crypto";
import {writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {atomicConfig} from "./config-store.mjs";
import {requirePermission} from "../../packages/domain/permissions.mjs";

function endpoints(site,api){
 let storefront,transfer;
 try{storefront=new URL(site);transfer=new URL(api);}catch{throw Error("ONLINE_ADDRESS_INVALID");}
 if([storefront,transfer].some(u=>u.protocol!=="https:"||u.username||u.password||u.hash||u.search)||
    !["/","/customer"].includes(storefront.pathname)||transfer.pathname!=="/api/v1/stock")throw Error("ONLINE_ADDRESS_INVALID");
 storefront.pathname="/customer";
 return {site:storefront.href,endpoint:transfer.href};
}
export function onlineSettings(config){
 const transfer=config.transfer;
 return {site:config.online?.site??(transfer?.endpoint?new URL("/customer",transfer.endpoint).href:""),endpoint:transfer?.endpoint??"",updatedAt:config.online?.updatedAt??""};
}
export function configureOnline(dir,config,ctx,form){
 requirePermission(ctx.actor,"stores.manage",ctx.storeId);
 if(!dir||ctx.recoveryPending)throw Error("FORBIDDEN");
 if(form.get("action")==="online.disable"){
  if(form.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");
  const next={...config,transfer:null,online:null};
  atomicConfig(dir,next);config.transfer=null;config.online=null;
  return {status:"online_disabled"};
 }
 const {site,endpoint}=endpoints(form.get("site"),form.get("api"));
 const key=form.get("stockKey")?.trim();
 const existing=config.transfer;
 if(!key&&existing?.endpoint!==endpoint||key&&!/^[a-f0-9]{64}$/.test(key))throw Error("ONLINE_KEY_INVALID");
 let keyFile=existing?.keyFile;
 if(key){
  keyFile=join(dir,"stock-"+randomUUID()+".key");
  writeFileSync(keyFile,key+"\n",{flag:"wx",mode:0o600});
 }
 const transfer={endpoint,actorId:ctx.actor.id,...(keyFile?{keyFile}:{keyEnv:existing?.keyEnv??"SAHIN_STOCK_KEY"})};
 const next={...config,transfer,online:{site,updatedAt:ctx.at}};
 try{atomicConfig(dir,next);}catch(error){if(key)rmSync(keyFile,{force:true});throw error;}
 config.transfer=next.transfer;config.online=next.online;
 return {status:"online_saved"};
}
export async function checkOnline(config,ctx,{fetchImpl=fetch}={}){
 requirePermission(ctx.actor,"stores.manage",ctx.storeId);
 if(ctx.recoveryPending)throw Error("FORBIDDEN");
 const settings=onlineSettings(config);
 const urls=endpoints(settings.site,settings.endpoint);
 const site=new URL("/api/v1/offers",urls.site);
 site.searchParams.set("store",ctx.storeId);
 const options={redirect:"error",signal:AbortSignal.timeout(5000)};
 try{
  const [health,publication]=await Promise.all([fetchImpl(new URL("/health",urls.endpoint),options),fetchImpl(site,options)]);
  if(!health.ok||!publication.ok)throw Error();
  const [api,offers]=await Promise.all([health.json(),publication.json()]);
  if(api.service!=="sahin-central"||api.apiVersion!==1||offers.storeId!==ctx.storeId)throw Error();
  return {status:"online_reachable",onlineCheck:{published:offers.available===true}};
 }catch{throw Error("ONLINE_CONNECTION_FAILED");}
}
