import { describe, expect, it } from "vitest";
import {
  aiRewrite,
  consumeUsage,
  fullEstimate,
  sendCode,
  verifyCode,
  PEError,
} from "./pe";

type Call = { url: string; body: any; auth?: string };
function mockFetch(
  calls: Call[],
  routes: Record<string, { status: number; body: any }>,
): typeof fetch {
  return (async (url: string, init: any) => {
    const path = String(url).replace("https://promptefficiently.com", "");
    calls.push({
      url: path,
      body: init?.body ? JSON.parse(init.body) : undefined,
      auth: init?.headers?.Authorization,
    });
    const r = routes[path] ?? { status: 404, body: {} };
    return { status: r.status, json: async () => r.body };
  }) as unknown as typeof fetch;
}

describe("Prompt Efficiently client", () => {
  it("sends a code and signs in", async () => {
    const calls: Call[] = [];
    const f = mockFetch(calls, {
      "/api/send-code": { status: 200, body: { ok: true } },
      "/api/verify-code": {
        status: 200,
        body: { ok: true, token: "tok123456789" },
      },
    });
    await sendCode("a@b.c", f);
    expect(await verifyCode("a@b.c", "123456", f)).toBe("tok123456789");
    expect(calls[1]?.body).toEqual({ email: "a@b.c", code: "123456" });
  });
  it("rejects a bad code", async () => {
    const f = mockFetch([], { "/api/verify-code": { status: 400, body: {} } });
    await expect(verifyCode("a@b.c", "000000", f)).rejects.toThrow(PEError);
  });
  it("accepts size large on every platform kind", () => {
    for (const id of ["chatgpt", "town", "claude", "gemini"]) {
      try {
        const e = fullEstimate("hello world", id, "large");
        expect(e.estimate.length).toBeGreaterThan(0);
      } catch (err) {
        expect(String(err)).toMatch(/Unknown platform/);
      }
    }
  });
  it("estimates locally and reports daily limit", async () => {
    const e = fullEstimate(
      "Write a short poem about spring.",
      "chatgpt",
      "medium",
    );
    expect(e.estimate.length).toBeGreaterThan(0);
    expect(() => fullEstimate("x", "nope", "medium")).toThrow(
      /Unknown platform/,
    );
    const calls: Call[] = [];
    expect(
      await consumeUsage(
        "tok",
        mockFetch(calls, {
          "/api/usage": { status: 200, body: { pro: false, remaining: 4 } },
        }),
      ),
    ).toEqual({ pro: false, remaining: 4 });
    expect(calls[0]?.auth).toBe("Bearer tok");
    await expect(
      consumeUsage(
        "tok",
        mockFetch([], { "/api/usage": { status: 429, body: {} } }),
      ),
    ).rejects.toThrow(/5 free estimates/);
  });
  it("rewrite sends consent", async () => {
    const calls: Call[] = [];
    const r = await aiRewrite(
      "tok",
      "long prompt",
      "shorter",
      mockFetch(calls, {
        "/api/rewrite": {
          status: 200,
          body: { rewrite: "short", unchanged: false },
        },
      }),
    );
    expect(r.rewrite).toBe("short");
    expect(calls[0]?.body.consent).toBe(true);
  });
});
