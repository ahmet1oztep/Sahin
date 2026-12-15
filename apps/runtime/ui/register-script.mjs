export const registerScript = String.raw`
(() => {
 const root=document.querySelector("[data-register]");
 if(!root)return;
 const search=root.querySelector("[data-register-search]"), query=search.elements.query;
 const checkout=root.querySelector('form[method="post"]'), fields=checkout.elements;
 const results=root.querySelector("[data-register-results]"), list=root.querySelector("[data-register-cart]");
 const output=root.querySelector("[data-register-feedback]");
 const de=root.lang==="de",t=(a,b)=>de?b:a;
 const format=new Intl.NumberFormat(de?"de-DE":"tr-TR",{style:"currency",currency:"EUR"});
 const euro=n=>format.format(n/100);
 const draftKey="sahin.register."+root.dataset.draftScope;
 const cart=new Map();
 try{
  if(root.dataset.saved==="yes")sessionStorage.removeItem(draftKey);
  const draft=JSON.parse(sessionStorage.getItem(draftKey)??"null");
  if(draft){
   for(const row of draft.cart)cart.set(row.id,row);
   fields.requestId.value=draft.requestId;
  }
 }catch{}
 const value=()=>[...cart.values()].reduce((sum,row)=>sum+row.quantity*row.price,0);
 function tendered(){
  const raw=fields.received.value.trim().replace(",",".");
  return /^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(raw)?Math.round(Number(raw)*100):null;
 }
 function button(label,action){
  const el=document.createElement("button");el.type="button";el.textContent=label;el.addEventListener("click",action);return el;
 }
 function draw(){
  fields.cart.value=JSON.stringify([...cart.values()]);
  try{sessionStorage.setItem(draftKey,JSON.stringify({requestId:fields.requestId.value,cart:[...cart.values()]}));}catch{}
  list.replaceChildren();
  for(const item of cart.values()){
   const row=document.createElement("div");
   row.append(document.createTextNode(item.name+" · "+item.quantity+" × "+euro(item.price)+" "),
    button("−",()=>{if(--item.quantity<1)cart.delete(item.id);draw();}),
    button("+",()=>{item.quantity=Math.min(999,item.quantity+1);draw();}),
    button(t("Sil","Entfernen"),()=>{cart.delete(item.id);draw();}));
   const batch=document.createElement("input");
   batch.maxLength=80;batch.value=item.batch??"";batch.placeholder=t("Parti (varsa)","Charge (falls bekannt)");
   batch.setAttribute("aria-label",batch.placeholder);
   batch.addEventListener("change",()=>{item.batch=batch.value.trim();fields.cart.value=JSON.stringify([...cart.values()]);});
   row.append(batch);list.append(row);
  }
  checkout.querySelector("button").disabled=!cart.size;
  root.querySelector("[data-register-total]").textContent=euro(value());
  root.querySelector("[data-register-change]").textContent=tendered()===null?"—":euro(Math.max(0,tendered()-value()));
  const card=fields.payment.value==="card";
  for(const el of root.querySelectorAll("[data-cash]"))el.hidden=card;
  root.querySelector("[data-card]").hidden=!card;
 }
 function add(row){
  const old=cart.get(row.id);
  if(!old&&cart.size>=100)return;
  cart.set(row.id,{id:row.id,name:de?row.name_de:row.name_tr,price:row.price_cents,batch:old?.batch,quantity:Math.min((old?.quantity??0)+1,999)});
  results.replaceChildren();query.focus();draw();
 }
 let lookups=Promise.resolve();
 search.addEventListener("submit",event=>{
  event.preventDefault();
  const term=query.value.trim();if(!term)return;
  query.value="";
  lookups=lookups.then(async()=>{
   try{
    const response=await fetch("/app?registerLookup="+encodeURIComponent(term),{cache:"no-store"});
    if(!response.ok)throw Error();
    const rows=await response.json();
    results.replaceChildren();
    output.textContent=rows.length?"":t("Ürün bulunamadı.","Artikel nicht gefunden.");
    if(rows.length===1&&rows[0].exact)add(rows[0]);
    else for(const row of rows)results.append(button((de?row.name_de:row.name_tr)+" · "+euro(row.price_cents),()=>add(row)));
   }catch{output.textContent=t("Ürün sorgulanamadı.","Artikelsuche fehlgeschlagen.");}
  });
 });
 fields.payment.addEventListener("change",draw);
 fields.received.addEventListener("input",draw);
 root.querySelector("[data-register-clear]").addEventListener("click",()=>{
  if(cart.size&&!confirm(t("Sepet silinsin mi?","Warenkorb leeren?")))return;
  cart.clear();draw();query.focus();
 });
 checkout.addEventListener("submit",event=>{
  const cash=fields.payment.value==="cash",amount=tendered();
  if(!cart.size||(cash?(amount===null||amount<value()):!fields.cardConfirmed.checked)){
   event.preventDefault();output.textContent=t("Ödeme tutarını veya kart onayını kontrol edin.","Zahlungsbetrag oder Kartenbestätigung prüfen.");return;
  }
  fields.tendered.value=cash?amount:"";
  checkout.querySelector("button").disabled=true;
 });
 draw();
})();
`;
