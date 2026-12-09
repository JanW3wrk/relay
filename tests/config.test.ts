import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, resolveConfig } from "../src/config.js";
import { createRuntime } from "../src/pipeline.js";

describe("config", () => {
  it("stays in demo mode without a key", () => {
    expect(resolveConfig({}).mode).toBe("demo");
    expect(resolveConfig({}).model).toBe(DEFAULT_MODEL);
    expect(resolveConfig({ XAI_BASE_URL: "https://api.x.ai/v1/" }).baseUrl).toBe("https://api.x.ai/v1");
  });

  it("uses live mode when a key is set, unless demo is forced", () => {
    expect(resolveConfig({ XAI_API_KEY: "test-key" }).mode).toBe("live");
    expect(resolveConfig({ XAI_API_KEY: "test-key", GROK_MODE: "demo" }).mode).toBe("demo");
    expect(resolveConfig({ XAI_MODEL: "grok-4.7", XAI_API_KEY: "test-key" }).model).toBe("grok-4.7");
    expect(() => resolveConfig({ GROK_MODE: "live" })).toThrow(/XAI_API_KEY/);
  });

  it("does not call the network when selecting a client", () => {
    const live = createRuntime({ XAI_API_KEY: "test-key", XAI_MODEL: "grok-4.7" });
    expect(live.client.mode).toBe("live");
    const demo = createRuntime({ XAI_API_KEY: "test-key" }, { forceDemo: true });
    expect(demo.client.mode).toBe("demo");
  });
});
