// Dependency-free syntax and layer check.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);
for(const dir of ["packages","apps","tests","scripts"]){
  for(const path of walk(dir).filter(p=>/\.(mjs|cjs|js)$/.test(p))){
    execFileSync(process.execPath,["--check",path],{stdio:"inherit"});
    const source=readFileSync(path,"utf8");
    for(const m of source.matchAll(/(?:from\s+|import\s*)["'](\.[^"']+)["']/g)){
      const target=relative(process.cwd(),resolve(path,"..",m[1])).replaceAll("\\","/");
      if(path.startsWith("packages/core/")&&!target.startsWith("packages/core/"))throw Error("Core dependency: "+path);
      if(path.startsWith("packages/")&&target.startsWith("apps/"))throw Error("Domain depends on UI: "+path);
    }
  }
}
console.log("Syntax and layer checks OK");
