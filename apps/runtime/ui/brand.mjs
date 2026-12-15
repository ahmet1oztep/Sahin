// The approved, unchanged public brand asset. No filesystem path is supplied by a request.
import { readFileSync } from "node:fs";
export const brandPath="/assets/brand/sahin-original.webp";
export const brandLogo='<img class="brand-logo" src="'+brandPath+'" width="47" height="47" alt="">';
export function serveBrand(req,res,path) {
  if(path!==brandPath || !["GET","HEAD"].includes(req.method)) return false;
  const bytes=readFileSync(new URL("../../../assets/brand/sahin-original.webp",import.meta.url));
  res.writeHead(200,{"Content-Type":"image/webp","Content-Length":bytes.length,
    "Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff"});
  res.end(req.method==="HEAD"?undefined:bytes);
  return true;
}
