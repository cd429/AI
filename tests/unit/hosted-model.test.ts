import { afterEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { hostedModelConfig } from "@/modules/assistant/hosted-model";

const KEYS = ["MODEL_PROVIDER", "CLOUD_MODEL_ENABLED", "ANTHROPIC_API_KEY", "HOSTED_MODEL_DAILY_LIMIT"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

function set(v: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, v);
  resetEnvCache();
}

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  resetEnvCache();
});

describe("hosted model gate", () => {
  it("is off by default", () => {
    set({});
    expect(hostedModelConfig().enabled).toBe(false);
  });
  it("needs explicit opt-in, a key and a positive cap", () => {
    set({ MODEL_PROVIDER: "anthropic", CLOUD_MODEL_ENABLED: "true", HOSTED_MODEL_DAILY_LIMIT: "20" });
    expect(hostedModelConfig()).toMatchObject({ enabled: false, reason: expect.stringContaining("ANTHROPIC_API_KEY") });
    set({ MODEL_PROVIDER: "anthropic", CLOUD_MODEL_ENABLED: "true", ANTHROPIC_API_KEY: "test-not-real", HOSTED_MODEL_DAILY_LIMIT: "0" });
    expect(hostedModelConfig().enabled).toBe(false);
    set({ MODEL_PROVIDER: "anthropic", CLOUD_MODEL_ENABLED: "false", ANTHROPIC_API_KEY: "test-not-real", HOSTED_MODEL_DAILY_LIMIT: "20" });
    expect(hostedModelConfig().enabled).toBe(false);
    set({ MODEL_PROVIDER: "anthropic", CLOUD_MODEL_ENABLED: "true", ANTHROPIC_API_KEY: "test-not-real", HOSTED_MODEL_DAILY_LIMIT: "20" });
    expect(hostedModelConfig()).toEqual({ enabled: true, dailyLimit: 20 });
  });
});
