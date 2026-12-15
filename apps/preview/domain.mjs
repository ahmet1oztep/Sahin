// Isolated example data; assumes all shown units are at risk for illustrative offers.
import { defaultPolicy, expiryDiscountSuggestion } from "../../packages/core/expiry-discount.mjs";
import { discountedCents } from "../../packages/core/money.mjs";
export const lots=[
{id:"A-2601",barcode:"4000000000018",tr:"Tam yağlı süt 1 L",de:"Vollmilch 1 l",stock:24,days:2,price:1.49,type:"MHD"},
{id:"A-2602",barcode:"4000000000018",tr:"Tam yağlı süt 1 L",de:"Vollmilch 1 l",stock:36,days:9,price:1.49,type:"MHD"},
{id:"B-2601",barcode:"4000000000025",tr:"Doğal yoğurt 500 g",de:"Naturjoghurt 500 g",stock:18,days:1,price:1.79,type:"MHD"},
{id:"C-2601",barcode:"4000000000032",tr:"Taze tavuk göğsü",de:"Hähnchenbrustfilet",stock:8,days:0,price:6.49,type:"USE"},
{id:"D-2601",barcode:"4000000000049",tr:"Tam tahıllı ekmek",de:"Vollkornbrot",stock:12,days:4,price:2.79,type:"MHD"},
{id:"E-2601",barcode:"4000000000056",tr:"Taze kıyma",de:"Frisches Hackfleisch",stock:5,days:-1,price:4.99,type:"USE"},
{id:"F-2601",barcode:"4000000000063",tr:"Elma suyu 1 L",de:"Apfelsaft 1 l",stock:0,days:5,price:2.29,type:"MHD"},
{id:"G-2601",barcode:"4000000000070",tr:"Gouda peyniri",de:"Gouda",stock:9,days:-2,price:3.49,type:"MHD"}];
export function status(lot){if(lot.stock===0)return "empty";if(lot.days<0)return lot.type==="USE"?"blocked":"review";return lot.days<=defaultPolicy.watchDays?"soon":"normal";}
export function offer(lot){if(status(lot)!=="soon")return null;const discount=expiryDiscountSuggestion(lot.days,lot.stock);return discount===null?null:{discount,price:discountedCents(Math.round(lot.price*100),discount)/100};}
export function simulateSale(id,qty,source=lots){if(!Number.isSafeInteger(qty)||qty<1)return {ok:false,error:"quantity"};const lot=source.find(x=>x.id===id);if(!lot)return {ok:false,error:"unknown"};if(["blocked","review"].includes(status(lot)))return {ok:false,error:"restricted"};if(lot.stock<qty)return {ok:false,error:"insufficient"};return {ok:true,lots:source.map(x=>x.id===id?{...x,stock:x.stock-qty}:x),lot:{...lot,stock:lot.stock-qty},qty};}
export function filterLots(source,q="",filter="all"){const s=q.trim().toLocaleLowerCase();return source.filter(l=>(filter==="all"||status(l)===filter)&&[l.tr,l.de,l.barcode,l.id].some(v=>v.toLocaleLowerCase().includes(s)));}
