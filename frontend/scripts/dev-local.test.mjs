import { describe, expect, it } from "vitest";
import { localAppEnv, isLocalDockerEndpoint } from "./dev-local.mjs";

describe("local development isolation", () => {
  it("does not inherit deployment or identity configuration", () => {
    const env = localAppEnv(
      {
        PATH: "/bin",
        SPRING_PROFILES_ACTIVE: "identity",
        SPRING_APPLICATION_JSON: "{}",
        SPRING_DATASOURCE_URL: "jdbc:postgresql://remote/db",
        JAUSI_IDENTITY_ENABLED: "true",
        JAUSI_SWAGGER_ENABLED: "false",
        OIDC_CLIENT_SECRET: "remote",
        SERVER_ADDRESS: "0.0.0.0",
        JAVA_TOOL_OPTIONS: "-Dspring.profiles.active=identity",
      },
      "55432",
      "58080",
      "random-local",
    );
    expect(env).toMatchObject({
      PATH: "/bin",
      SPRING_PROFILES_ACTIVE: "demo",
      SPRING_DATASOURCE_URL: "jdbc:postgresql://127.0.0.1:55432/jausi",
      SPRING_DATASOURCE_PASSWORD: "random-local",
      SERVER_ADDRESS: "127.0.0.1",
      SERVER_PORT: "58080",
      JAUSI_IDENTITY_ENABLED: "false",
      JAUSI_SWAGGER_ENABLED: "true",
    });
    for (const key of [
      "SPRING_APPLICATION_JSON",
      "OIDC_CLIENT_SECRET",
      "JAVA_TOOL_OPTIONS",
    ])
      expect(env).not.toHaveProperty(key);
  });

  it("rejects remote Docker contexts", () => {
    expect(isLocalDockerEndpoint("unix:///var/run/docker.sock")).toBe(true);
    expect(isLocalDockerEndpoint("npipe:////./pipe/docker_engine")).toBe(true);
    expect(isLocalDockerEndpoint("ssh://server")).toBe(false);
    expect(isLocalDockerEndpoint("tcp://1.2.3.4:2375")).toBe(false);
  });
});
