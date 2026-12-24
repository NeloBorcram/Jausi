// A stateless local preview, not an API validator or authentication emulator.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { parse } from "yaml";

const contract = parse(
  readFileSync(new URL("../../api/openapi.yaml", import.meta.url), "utf8"),
);

function sample(schema) {
  if (schema.$ref) {
    const prefix = "#/components/schemas/";
    if (!schema.$ref.startsWith(prefix))
      throw new Error("Unsupported mock reference");
    const key = schema.$ref.slice(prefix.length);
    if (!Object.hasOwn(contract.components.schemas, key))
      throw new Error("Unknown mock schema");
    return sample(contract.components.schemas[key]);
  }
  if (Object.hasOwn(schema, "example")) return schema.example;
  if (Object.hasOwn(schema, "default")) return schema.default;
  if (schema.enum) return schema.enum[0];
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  switch (type) {
    case "object":
      return Object.fromEntries(
        (schema.required ?? []).map((key) => [
          key,
          sample(schema.properties[key]),
        ]),
      );
    case "array":
      return Array.from({ length: schema.minItems ?? 1 }, () =>
        sample(schema.items),
      );
    case "integer":
    case "number":
      return schema.minimum ?? 1;
    case "boolean":
      return false;
    case "string":
      if (schema.format === "email") return "developer@example.invalid";
      if (schema.format === "date-time") return "2026-01-01T00:00:00Z";
      return "Mock item";
    case "null":
      return null;
    default:
      throw new Error("Unsupported local mock schema");
  }
}

const routes = Object.entries(contract.paths).map(([pattern, operations]) => ({
  parts: pattern.split("/"),
  operations,
}));

export function mockResponse(method, path) {
  const denied = (status, code) => ({ status, body: { error: { code } } });
  if (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/auth/backchannel-logout" ||
    path === "/auth/migrate"
  ) {
    return denied(403, "FORBIDDEN");
  }
  const parts = path.split("/");
  const route = routes.find(
    ({ parts: pattern }) =>
      pattern.length === parts.length &&
      pattern.every((part, index) =>
        part.startsWith("{") ? parts[index] !== "" : part === parts[index],
      ),
  );
  const operation = route?.operations[method.toLowerCase()];
  if (!operation?.responses) return denied(404, "NOT_FOUND");
  const status = Object.keys(operation.responses).find((code) =>
    /^2\d\d$/.test(code),
  );
  if (!status) throw new Error("No success response in mock contract");
  const schema =
    operation.responses[status].content?.["application/json"]?.schema;
  return { status: Number(status), body: schema ? sample(schema) : undefined };
}

const limit = 262144;
const server = createServer(async (request, response) => {
  const send = (status, body) => {
    response.writeHead(status, {
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    });
    response.end(body === undefined ? undefined : JSON.stringify(body));
  };
  // Refuse browser requests re-bound to a non-loopback hostname. Vite preserves
  // the local origin's Host while proxying, so both ports are allowed.
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(request.headers.host ?? "")) {
    request.resume();
    return send(403, { error: { code: "FORBIDDEN" } });
  }
  try {
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > limit) {
        send(413, { error: { code: "PAYLOAD_TOO_LARGE" } });
        return;
      }
    }
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    const result = mockResponse(request.method, path);
    send(result.status, result.body);
  } catch {
    if (!response.headersSent) send(500, { error: { code: "INTERNAL" } });
  }
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(4010, "127.0.0.1", () =>
  console.log("Local API preview: http://127.0.0.1:4010"),
);
