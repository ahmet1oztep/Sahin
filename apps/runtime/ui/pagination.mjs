// Bound HTML output, not business data. Filtering happens before paging.
export const PAGE_SIZE=100;
export function pageSlice(rows,requested=1,size=PAGE_SIZE){
 const total=rows.length,pages=Math.max(1,Math.ceil(total/size));
 const page=Math.min(pages,Math.max(1,Number.isSafeInteger(requested)?requested:1));
 return {rows:rows.slice((page-1)*size,page*size),total,page,pages};
}
export function pageNavigation(p,{url,screen,q="",lot="",t}){
 if(p.pages<=1)return "";
 const link=(page,label)=>'<a class="decision-link" href="'+url(screen,{q,lot,page})+'">'+label+'</a>';
 return '<nav class="page-nav" aria-label="'+t("Sayfalar","Seiten")+'">'+
 (p.page>1?link(p.page-1,t("Önceki","Zurück")):"")+
 '<span>'+p.page+' / '+p.pages+' · '+p.total+' '+t("kayıt","Einträge")+'</span>'+
 (p.page<p.pages?link(p.page+1,t("Sonraki","Weiter")):"")+'</nav>';
}
