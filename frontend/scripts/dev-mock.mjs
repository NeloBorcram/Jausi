// Startet den Prism-Mock aus api/openapi.yaml und Vite im Modus "mock" zusammen.
// Direkt über Node statt über eine Shell, damit Strg+C beide Prozesse beendet.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const pfad = (relativ) => fileURLToPath(new URL(relativ, import.meta.url));

const prozesse = [
  [
    pfad("../node_modules/@stoplight/prism-cli/dist/index.js"),
    "mock",
    pfad("../../api/openapi.yaml"),
    "--host",
    "127.0.0.1",
    "--port",
    "4010",
  ],
  [
    pfad("../node_modules/vite/bin/vite.js"),
    "--host",
    "127.0.0.1",
    "--mode",
    "mock",
  ],
].map((argumente) =>
  spawn(process.execPath, argumente, {
    cwd: pfad(".."),
    stdio: "inherit",
  }),
);

let beendet = false;
function beendeAlle(code) {
  if (beendet) return;
  beendet = true;
  for (const prozess of prozesse) prozess.kill();
  process.exitCode = code ?? 0;
}

for (const prozess of prozesse) prozess.on("exit", beendeAlle);
process.on("SIGINT", () => beendeAlle(0));
process.on("SIGTERM", () => beendeAlle(0));
