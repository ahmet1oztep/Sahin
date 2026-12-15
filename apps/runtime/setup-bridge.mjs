// Private child-process entry. Bounded JSON over stdin; no network listener or shell interpolation.
import { provisionFromInstaller } from "./setup-plan.mjs";
try {
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65536) throw Error("PLAN_TOO_LARGE");
    chunks.push(chunk);
  }
  const plan = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  provisionFromInstaller(process.argv[2], process.argv[3], plan);
  console.log("KURULUM_OK");
} catch (error) {
  const code = String(error.message);
  // Machine-readable stdout is independent of Node's stderr warnings.
  const safe=/^[A-Z0-9_]{1,100}$/.test(code)?code:
    error instanceof SyntaxError?"INVALID_PLAN_JSON":
    error.code==="ERR_INVALID_URL"?"INVALID_URL":
    error.code==="ENOENT"?"INPUT_FILE_MISSING":
    ["EPERM","EACCES"].includes(error.code)?"FILE_ACCESS_DENIED":
    error.code==="ENOSPC"?"DISK_FULL":
    error.code==="ERR_SQLITE_ERROR"?"DATABASE_SETUP_FAILED":"SETUP_FAILED";
  console.log("KURULUM_ERROR "+safe);
  process.exitCode = 1;
}
