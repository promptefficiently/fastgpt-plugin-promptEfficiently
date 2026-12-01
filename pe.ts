import { randomUUID } from "node:crypto";
import {
  PLATFORMS,
  estimateTokens,
  detectTaskType,
  computeEstimate,
} from "./estimator";

export const PE_ORIGIN = "https://promptefficiently.com";
const UA = "PromptEfficiently-FastGPT/0.1.0";

export class PEError extends Error {}

type FetchLike = typeof fetch;

async function request(
  path: string,
  token: string | null,
  data: unknown,
  f: FetchLike = fetch,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": UA,
  };
  if (token) headers.Authorization = "Bearer " + token;
  let res: Response;
  try {
    res = await f(PE_ORIGIN + path, {
      method: data === undefined ? "GET" : "POST",
      headers,
      signal: AbortSignal.timeout(20000),
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  } catch {
    throw new PEError(
      "Could not reach promptefficiently.com. Try again shortly.",
    );
  }
  let payload: any = {};
  try {
    payload = await res.json();
  } catch {
    payload = {};
  }
  return { status: res.status, payload };
}

export async function sendCode(email: string, f?: FetchLike) {
  const r = await request("/api/send-code", null, { email }, f);
  if (r.status !== 200)
    throw new PEError(
      "PE would not send a sign-in code to that email (" +
        (r.payload.error || r.status) +
        ").",
    );
}

export async function verifyCode(
  email: string,
  code: string,
  f?: FetchLike,
): Promise<string> {
  const r = await request("/api/verify-code", null, { email, code }, f);
  if (r.status !== 200 || !r.payload.ok || !r.payload.token)
    throw new PEError(
      "That sign-in code was not accepted. Codes expire after 10 minutes. Request a fresh one.",
    );
  return r.payload.token;
}

export async function consumeUsage(token: string, f?: FetchLike) {
  const r = await request("/api/usage", token, { requestId: randomUUID() }, f);
  if (r.status === 401) throw new PEError("PE session expired. Sign in again.");
  if (r.status === 429)
    throw new PEError(
      "The 5 free estimates for today are used. Upgrade to Pro at https://promptefficiently.com/app for unlimited estimates.",
    );
  if (r.status !== 200 || typeof r.payload.pro !== "boolean")
    throw new PEError(
      "PE quota check failed (" +
        (r.payload.error || r.status) +
        "). No estimate was counted.",
    );
  return { pro: r.payload.pro as boolean, remaining: r.payload.remaining };
}

export async function aiRewrite(
  token: string,
  text: string,
  mode: string,
  f?: FetchLike,
) {
  const r = await request(
    "/api/rewrite",
    token,
    { requestId: randomUUID(), text, consent: true, adult: true, mode },
    f,
  );
  if (r.status === 401) throw new PEError("PE session expired. Sign in again.");
  if (r.status === 429)
    throw new PEError(
      "The free AI rewrites are used on this PE account. Upgrade to Pro at https://promptefficiently.com/app for more.",
    );
  if (r.status !== 200)
    throw new PEError(
      "PE rewrite failed (" + (r.payload.error || r.status) + ").",
    );
  return r.payload as {
    rewrite: string;
    unchanged?: boolean;
    warning?: string;
  };
}

export function fullEstimate(
  text: string,
  platformId: string,
  size: string,
  planId?: string | null,
) {
  if (size === "large") size = "big";
  const platform: any = (PLATFORMS as any[]).find((p) => p.id === platformId);
  if (!platform) throw new PEError("Unknown platform '" + platformId + "'.");
  const plan = planId
    ? (platform.plans || []).find((p: any) => p.id === planId)
    : null;
  if (planId && !plan)
    throw new PEError(
      "Unknown plan '" + planId + "' for " + platform.name + ".",
    );
  const tt: any = detectTaskType(text);
  const tokens = estimateTokens(text);
  const e: any = computeEstimate(platform, size, plan, tt && tt.key, tokens);
  return {
    platform: platform.name as string,
    plan: (platform.kind === "tokens"
      ? "Pay per use"
      : plan
        ? plan.label
        : "Free") as string,
    taskType: (tt ? tt.label : "") as string,
    roughInputTokens: tokens as number,
    estimate: e.rangeText as string,
    detail: e.subText as string,
    verdictText: e.verdictText as string,
    confidence: (platform.confidence ||
      platform.unverified ||
      "Rough estimate, not a quote.") as string,
    disclaimer:
      "Rough guide, not a quote or a reading of your balance. promptefficiently.com",
  };
}
