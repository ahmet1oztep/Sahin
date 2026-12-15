// HTTPS transport adapter. Host config is trusted, redirects are forbidden.
export function createStockHttpSender(endpoint,{fetchImpl=fetch,timeoutMs=10000}={}){
 const url=new URL(endpoint);
 if(url.protocol!=="https:"||url.username||url.password||url.hash)throw Error("HTTPS_ENDPOINT_REQUIRED");
 return async ({storeId,json,signature})=>{
  const response=await fetchImpl(url,{method:"POST",redirect:"error",headers:{"content-type":"application/json","x-sahin-store":storeId,"x-sahin-signature":signature},body:json,signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok)throw Error("TRANSFER_HTTP_ERROR");
  return response.json();
 };
}
