// Runs the end-to-end tests locally against the packaged app.
// Needs Docker, Java 21 and a built frontend (npm run build). Usage: node scripts/e2e-local.mjs
// Each run uses its own database container and free ports, so runs can happen in parallel.
// The database password is generated per run and never stored.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";

const frontend = resolve(import.meta.dirname, "..");
const backend = resolve(frontend, "../backend");
const password = randomBytes(12).toString("hex");
const container = `jausi-e2e-db-${randomBytes(4).toString("hex")}`;
const win = process.platform === "win32";

// Asks the OS for a free TCP port by listening on port 0, then releases it.
function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(String(port)));
    });
  });
}

function run(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: win, ...options });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
}

let app;
let appExited = false;
let containerStarted = false;
function cleanup() {
  if (app && !app.killed) {
    if (win) spawnSync("taskkill", ["/pid", String(app.pid), "/T", "/F"]);
    else app.kill();
  }
  // Only removes the container this run created (unique name).
  if (containerStarted)
    spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" });
}
process.on("exit", cleanup);
// Ctrl+C and kill signals exit normally so the "exit" handler above runs.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(130));
}

const dbPort = process.env.E2E_DB_PORT ?? (await freePort());
const appPort = process.env.E2E_APP_PORT ?? (await freePort());

containerStarted = true;
run("docker", [
  "run",
  "-d",
  "--name",
  container,
  "-e",
  `POSTGRES_PASSWORD=${password}`,
  "-e",
  "POSTGRES_DB=jausi",
  "-p",
  `127.0.0.1:${dbPort}:5432`,
  "postgres:17.7-alpine",
]);

mkdirSync(resolve(backend, "target/classes/static"), { recursive: true });
cpSync(resolve(frontend, "dist"), resolve(backend, "target/classes/static"), {
  recursive: true,
});

const env = {
  ...process.env,
  SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/jausi`,
  SPRING_DATASOURCE_USERNAME: "postgres",
  SPRING_DATASOURCE_PASSWORD: password,
  SERVER_PORT: appPort,
  JAVA_TOOL_OPTIONS:
    "-Djdk.net.unixdomain.tmpdir=" + (win ? "C:\\tmp\\jdk-uds" : "/tmp"),
};
delete env.NoDefaultCurrentDirectoryInExePath; // lets cmd find mvnw.cmd in the working directory
if (win) mkdirSync("C:\\tmp\\jdk-uds", { recursive: true });
app = spawn(
  win ? "cmd" : "./mvnw",
  [...(win ? ["/c", "mvnw.cmd"] : []), "-q", "spring-boot:run"],
  {
    cwd: backend,
    env,
    stdio: "inherit",
  },
);

app.on("exit", () => (appExited = true));
const base = `http://localhost:${appPort}`;
for (let i = 0; ; i++) {
  try {
    if ((await fetch(`${base}/actuator/health`)).ok) break;
  } catch {}
  if (appExited || i > 90) throw new Error("app did not become healthy");
  await new Promise((r) => setTimeout(r, 2000));
}

const result = spawnSync(
  "npx",
  ["playwright", "test", ...process.argv.slice(2)],
  {
    cwd: frontend,
    stdio: "inherit",
    shell: win,
    env: { ...process.env, E2E_BASE_URL: base },
  },
);
process.exit(result.status ?? 1);
