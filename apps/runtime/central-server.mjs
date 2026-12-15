import { body,reply,serverFor,handleError } from "./http.mjs";
import { acceptStockSnapshot } from "../../packages/storage/central-snapshot-service.mjs";
import { publicOffers } from "../../packages/storage/public-offers.mjs";
export function centralServer(db,config){
 return serverFor(config,async(req,res)=>{
  try{
   const u=new URL(req.url,"http://localhost"),at=new Date().toISOString();
   if(req.method==="GET"&&u.pathname==="/health")return reply(res,200,{service:"sahin-central",apiVersion:1});
   if(req.method==="GET"&&u.pathname==="/api/v1/offers")return reply(res,200,publicOffers(db,{storeId:u.searchParams.get("store")??"",at}));
   if(req.method==="POST"&&u.pathname==="/api/v1/stock"){
    const storeId=req.headers["x-sahin-store"],signature=req.headers["x-sahin-signature"];
    const env=typeof storeId==="string"&&Object.hasOwn(config.storeKeyEnvs??{},storeId)?config.storeKeyEnvs[storeId]:null;
    const key=env?process.env[env]:null;
    if(!key)return reply(res,401,{error:"UNAUTHORIZED"});
    return reply(res,200,acceptStockSnapshot(db,{json:await body(req),signature},{storeId,key,receivedAt:at}));
   }
   return reply(res,404,{error:"NOT_FOUND"});
  }catch(e){handleError(res,e);}
 });
}
