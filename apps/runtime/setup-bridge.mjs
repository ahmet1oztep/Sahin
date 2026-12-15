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
  console.error(/^[A-Z0-9_]{1,100}$/.test(code) ? code : "SETUP_FAILED");
  process.exitCode = 1;
}
