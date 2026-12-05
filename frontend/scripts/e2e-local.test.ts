import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// The throwaway database of the local E2E run must not be reachable from the network.

const script = resolve(import.meta.dirname, "e2e-local.mjs");
let dir: string | undefined;

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

// The stand-in for docker is a shell script, so this cannot run on Windows.
describe.skipIf(process.platform === "win32")("e2e-local database", () => {
  it("publishes the database port on 127.0.0.1 only", () => {
    dir = mkdtempSync(join(tmpdir(), "jausi-e2e-local-"));
    const log = join(dir, "docker.log");
    const docker = join(dir, "docker");
    // Records the arguments; failing "run" ends the script before it starts the app.
    writeFileSync(
      docker,
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$DOCKER_LOG"\n[ "$1" != run ]\n',
    );
    chmodSync(docker, 0o755);

    spawnSync(process.execPath, [script], {
      env: {
        ...process.env,
        PATH: `${dir}${delimiter}${process.env.PATH}`,
        DOCKER_LOG: log,
        E2E_DB_PORT: "54999",
      },
      timeout: 20_000,
    });

    const run = readFileSync(log, "utf8")
      .split("\n")
      .find((line) => line.startsWith("run "));
    expect(run).toMatch(/(-p|--publish) 127\.0\.0\.1:54999:5432 /);
  });
});
