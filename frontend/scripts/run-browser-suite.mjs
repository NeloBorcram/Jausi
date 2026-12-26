// Explicit subsets for routine CI. The unfiltered playwright command still runs every test.
import { readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const suites = JSON.parse(
  readFileSync(new URL("e2e-suites.json", root), "utf8"),
);
const [suite, ...args] = process.argv.slice(2);
if (!Object.hasOwn(suites, suite) || !suites[suite].length)
  throw new Error("Specify a nonempty smoke or fixtures suite");

const specs = suites[suite].map((file) => {
  if (
    !/^[a-z0-9-]+\.spec\.ts$/.test(file) ||
    !statSync(new URL(`e2e/${file}`, root)).isFile()
  )
    throw new Error(`Missing or invalid browser spec: ${file}`);
  return `e2e/${file}`;
});
if (new Set(specs).size !== specs.length)
  throw new Error(`Duplicate browser spec in ${suite}`);

const result = spawnSync(
  process.execPath,
  [
    fileURLToPath(new URL("node_modules/@playwright/test/cli.js", root)),
    "test",
    ...specs,
    ...args,
  ],
  { cwd: fileURLToPath(root), stdio: "inherit" },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
