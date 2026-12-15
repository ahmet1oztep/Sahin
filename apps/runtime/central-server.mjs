import { serveBrand } from "./ui/brand.mjs";
import { acceptDailyWorkbook } from "./daily-workbook.mjs";
import { acceptWorkbook,mime } from "./stock-workbook.mjs";
import { emailSettings,initEmail,subscriptionRoute } from "./email-channel.mjs";
import { renderCustomer } from "../preview/customer-view.mjs";
import { htmlReply } from "./ui/shell.mjs";
import { realpathSync,statSync,readFileSync } from "node:fs";
import { resolve,relative,extname,isAbsolute } from "node:path";
import { binaryBody,body,reply,serverFor,handleError } from "./http.mjs";
import { acceptStockSnapshot } from "../../packages/storage/central-snapshot-service.mjs";
import { publicOffers } from "../../packages/storage/public-offers.mjs";
export function centralServer(db,config){
 const email=config.recoveryPending?null:emailSettings(config);if(email)initEmail(db);
 return serverFor(config,async(req,res)=>{
  try{
   const u=new URL(req.url,"http://localhost"),at=new Date().toISOString();
   if(req.method==="GET"&&u.pathname==="/health")return reply(res,200,{service:"sahin-central",apiVersion:1});
   if(config.recoveryPending&&!["/api/v1/stock","/api/v1/stock.xlsx"].includes(u.pathname))return reply(res,503,{error:"RECOVERY_PENDING"});
   if(u.pathname==="/subscription"&&email)return await subscriptionRoute(req,res,db,email,u);
   if(serveBrand(req,res,u.pathname))return;
   if(req.method==="GET"&&u.pathname==="/customer"){
    const stores=db.prepare("SELECT id FROM central_stores WHERE active=1 ORDER BY id").all().map(s=>s.id);
    const storeId=u.searchParams.get("store")??(stores.length===1?stores[0]:"");
    const live=stores.includes(storeId)?publicOffers(db,{storeId,at}):{storeId:"",available:false,offers:[]};
    const html=renderCustomer({lang:u.searchParams.get("lang")==="de"?"de":"tr",q:(u.searchParams.get("q")??"").slice(0,100),live,stores,subscriptionEnabled:!!email});
    return htmlReply(res,200,html,{"Content-Security-Policy":"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
   }
   if(req.method==="GET"&&/^\/images\/products\/[A-Za-z0-9_-]{1,100}\.(png|jpg|jpeg|webp)$/.test(u.pathname)){
    if(!config.productImagesDir||!db.prepare("SELECT id FROM central_products WHERE image_path=? AND active=1").get(u.pathname))return reply(res,404,{error:"NOT_FOUND"});
    try{
     const root=realpathSync(config.productImagesDir),file=realpathSync(resolve(root,u.pathname.split("/").at(-1))),rel=relative(root,file),stat=statSync(file);
     if(!rel||rel.startsWith("..")||isAbsolute(rel)||!stat.isFile()||stat.size>5*1024*1024)return reply(res,404,{error:"NOT_FOUND"});
     const types={".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp"};
     res.writeHead(200,{"Content-Type":types[extname(u.pathname)],"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});return res.end(readFileSync(file));
    }catch{return reply(res,404,{error:"NOT_FOUND"});}
   }
   if(req.method==="GET"&&u.pathname==="/api/v1/offers")return reply(res,200,publicOffers(db,{storeId:u.searchParams.get("store")??"",at}));
   if(req.method==="POST"&&["/api/v1/stock","/api/v1/stock.xlsx","/api/v1/daily-stock"].includes(u.pathname)){
    const storeId=req.headers["x-sahin-store"],signature=req.headers["x-sahin-signature"];
    const env=typeof storeId==="string"&&Object.hasOwn(config.storeKeyEnvs??{},storeId)?config.storeKeyEnvs[storeId]:null;
    const keyPath=typeof storeId==="string"&&Object.hasOwn(config.storeKeyFiles??{},storeId)?config.storeKeyFiles[storeId]:null;
    const key=keyPath?readFileSync(keyPath,"utf8").trim():env?process.env[env]:null;
    if(!key)return reply(res,401,{error:"UNAUTHORIZED"});
    if(u.pathname==="/api/v1/daily-stock"){if(!config.spreadsheetDir)return reply(res,415,{error:"WORKBOOK_NOT_CONFIGURED"});return reply(res,200,acceptDailyWorkbook(db,{storeId,json:await body(req,32*1024*1024),signature,key,dir:config.spreadsheetDir,at}));}
    if(u.pathname.endsWith(".xlsx")){if(!config.spreadsheetDir||req.headers["content-type"]!==mime)return reply(res,415,{error:"WORKBOOK_NOT_CONFIGURED"});return reply(res,200,acceptWorkbook(db,{storeId,revision:Number(req.headers["x-sahin-revision"]),bytes:await binaryBody(req,16*1024*1024),signature,key,dir:config.spreadsheetDir}));}
    const json=await body(req);
    if(config.recoveryPending){
     const s=JSON.parse(json),baseline=config.recovery?.baseline?.stores?.find(x=>x.id===storeId);
     if(!baseline||!Number.isSafeInteger(s.revision)||s.revision<=baseline.revision||Date.parse(s.capturedAt)<Date.parse(config.recovery.startedAt))throw Error("RECOVERY_SNAPSHOT_REQUIRED");
    }
    return reply(res,200,acceptStockSnapshot(db,{json,signature},{storeId,key,receivedAt:at}));
   }
   return reply(res,404,{error:"NOT_FOUND"});
  }catch(e){handleError(res,e);}
 });
}
