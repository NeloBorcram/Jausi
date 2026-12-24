// Starts the local contract mock and Vite in mode "mock" together.
// Runs directly via Node instead of a shell so that Ctrl+C stops both processes.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const resolve = (relative) => fileURLToPath(new URL(relative, import.meta.url));

const admin = process.argv.includes("--admin");
if (admin)
  console.log(
    "Read-only synthetic admin UI preview; no real authentication or database.",
  );

const children = [
  [resolve("./dev-contract-mock.mjs")],
  [
    resolve("../node_modules/vite/bin/vite.js"),
    "--host",
    "127.0.0.1",
    "--port",
    "5173",
    "--strictPort",
    "--mode",
    admin ? "mock-admin" : "mock",
  ],
].map((args) =>
  spawn(process.execPath, args, {
    cwd: resolve(".."),
    stdio: "inherit",
  }),
);

let stopped = false;
function stopAll(code) {
  if (stopped) return;
  stopped = true;
  for (const child of children) child.kill();
  process.exitCode = code ?? 0;
}

for (const child of children) {
  child.on("exit", (code) => stopAll(code ?? 1));
  child.on("error", (error) => {
    console.error(error.message);
    stopAll(1);
  });
}
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
