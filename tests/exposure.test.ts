import { describe, expect, it } from "vitest";
import { exposureError, isLoopbackHost, resolveConfig } from "../src/config.js";
import { startServer } from "../src/server.js";

const smartlead = { SMARTLEAD_API_KEY: "sl-test", SMARTLEAD_CAMPAIGN_ID: "1" };

describe("public exposure guard", () => {
  it("treats only loopback addresses as local", () => {
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("::1")).toBe(true);
    expect(isLoopbackHost("0.0.0.0")).toBe(false);
    expect(isLoopbackHost("::")).toBe(false);
  });

  it("refuses a public writable server that holds credentials and no password", () => {
    const message = exposureError(resolveConfig({ ...smartlead, GROK_MODE: "demo" }), "0.0.0.0");
    expect(message).toContain("ADMIN_PASSWORD");
    expect(message).toContain("Smartlead");
    expect(exposureError(resolveConfig({ XAI_API_KEY: "xai-test" }), "0.0.0.0")).toContain("XAI_API_KEY");
    expect(
      exposureError(resolveConfig({ SMTP_HOST: "smtp.example", SMTP_FROM: "a@b.example", GROK_MODE: "demo" }), "::"),
    ).toContain("SMTP");
  });

  it("allows a password, read-only mode, loopback, or a keyless demo", () => {
    expect(exposureError(resolveConfig({ ...smartlead, GROK_MODE: "demo", ADMIN_PASSWORD: "x" }), "0.0.0.0")).toBeNull();
    expect(exposureError(resolveConfig({ ...smartlead, GROK_MODE: "demo", READ_ONLY_DEMO: "1" }), "0.0.0.0")).toBeNull();
    expect(exposureError(resolveConfig({ ...smartlead, GROK_MODE: "demo" }), "127.0.0.1")).toBeNull();
    expect(exposureError(resolveConfig({ GROK_MODE: "demo" }), "0.0.0.0")).toBeNull();
  });

  it("startServer throws instead of serving with no password", async () => {
    await expect(
      startServer({ port: 0, host: "0.0.0.0", env: { ...smartlead, GROK_MODE: "demo" } }),
    ).rejects.toThrow(/ADMIN_PASSWORD/);
  });
});
