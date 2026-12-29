// Run the real app locally with an isolated, disposable database and Vite hot reload.
// This is an interactive development command, not a release build.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const frontend = resolve(import.meta.dirname, "..");
const backend = resolve(frontend, "../backend");
const win = process.platform === "win32";

export function isLocalDockerEndpoint(endpoint) {
  return (
    endpoint.startsWith("unix:///") || endpoint.startsWith("npipe:////./pipe/")
  );
}

export function localAppEnv(source, dbPort, appPort, password) {
  const env = Object.fromEntries(
    Object.entries(source).filter(
      ([key]) =>
        !/^(SPRING_|JAUSI_|OIDC_|SERVER_|MANAGEMENT_|JAVA_TOOL_OPTIONS$|JDK_JAVA_OPTIONS$|_JAVA_OPTIONS$|MAVEN_OPTS$|MAVEN_ARGS$)/i.test(
          key,
        ),
    ),
  );
  return {
    ...env,
    SPRING_PROFILES_ACTIVE: "demo",
    SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/jausi`,
    SPRING_DATASOURCE_USERNAME: "postgres",
    SPRING_DATASOURCE_PASSWORD: password,
    SERVER_ADDRESS: "127.0.0.1",
    SERVER_PORT: appPort,
    JAUSI_IDENTITY_ENABLED: "false",
    JAUSI_SWAGGER_ENABLED: "true",
  };
}

function freePort() {
  return new Promise((ok, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = String(server.address().port);
      server.close(() => ok(port));
    });
  });
}

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { stdio: "inherit", ...options });
  if (result.status !== 0) throw new Error(`${cmd} ${args[0]} failed`);
  return result;
}

async function main() {
  const vite = resolve(frontend, "node_modules/vite/bin/vite.js");
  if (!existsSync(vite)) throw new Error("First run npm ci in frontend/");
  const endpoint =
    (!process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) ||
    run(
      "docker",
      [
        "context",
        "inspect",
        "--format",
        "{{.Endpoints.docker.Host}}",
        ...(process.env.DOCKER_CONTEXT ? [process.env.DOCKER_CONTEXT] : []),
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    ).stdout.trim();
  if (!isLocalDockerEndpoint(endpoint))
    throw new Error("Use a local Docker engine (not a remote context)");

  const password = randomBytes(18).toString("hex");
  const container = `jausi-local-db-${randomBytes(8).toString("hex")}`;
  const ports = new Set();
  while (ports.size < 3) ports.add(await freePort());
  const [dbPort, appPort, uiPort] = ports;
  let started = false;
  const children = [];
  let stopped = false;
  function cleanup() {
    if (stopped) return;
    stopped = true;
    for (const child of children) {
      if (!child.pid) continue;
      try {
        if (win)
          spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
            stdio: "ignore",
          });
        else process.kill(-child.pid, "SIGTERM");
      } catch {
        /* child already exited */
      }
    }
    if (started)
      spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" });
  }
  process.on("exit", cleanup);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => process.exit(130));

  function child(cmd, args, options) {
    const proc = spawn(cmd, args, {
      stdio: "inherit",
      detached: !win,
      ...options,
    });
    children.push(proc);
    proc.on("error", (error) => {
      console.error(error.message);
      process.exit(1);
    });
    proc.on("exit", (code) => process.exit(code ?? 1));
    return proc;
  }

  // --rm removes this run's container and anonymous volume when it stops.
  run(
    "docker",
    [
      "run",
      "--rm",
      "-d",
      "--name",
      container,
      "-e",
      "POSTGRES_PASSWORD",
      "-e",
      "POSTGRES_DB=jausi",
      "-p",
      `127.0.0.1:${dbPort}:5432`,
      "postgres:17.7-alpine",
    ],
    { env: { ...process.env, POSTGRES_PASSWORD: password } },
  );
  started = true;
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (
      spawnSync(
        "docker",
        [
          "exec",
          container,
          "pg_isready",
          "-h",
          "127.0.0.1",
          "-U",
          "postgres",
          "-d",
          "jausi",
        ],
        { stdio: "ignore" },
      ).status === 0
    ) {
      ready = true;
      break;
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  if (!ready) throw new Error("Local PostgreSQL did not become ready");

  const mavenArgs = [
    "-q",
    "-Dmaven.test.skip=true",
    "-Dspotless.check.skip=true",
    "spring-boot:run",
  ];
  child(
    win ? "cmd.exe" : "bash",
    [...(win ? ["/d", "/c", "mvnw.cmd"] : ["mvnw"]), ...mavenArgs],
    { cwd: backend, env: localAppEnv(process.env, dbPort, appPort, password) },
  );
  for (let i = 0; ; i++) {
    try {
      if (
        (
          await fetch(`http://127.0.0.1:${appPort}/actuator/health`, {
            signal: AbortSignal.timeout(2000),
          })
        ).ok
      )
        break;
    } catch {
      /* starting */
    }
    if (i >= 150) throw new Error("Local application did not become healthy");
    await new Promise((done) => setTimeout(done, 2000));
  }
  console.log(
    `\nLocal Jausi: http://127.0.0.1:${uiPort} (demo login from README). Ctrl+C discards this run's database.\n`,
  );
  child(
    process.execPath,
    [vite, "--host", "127.0.0.1", "--port", uiPort, "--strictPort"],
    { cwd: frontend, env: { ...process.env, JAUSI_LOCAL_API_PORT: appPort } },
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
