import {
  createToolHandler,
  defineToolSet,
  type InputSchemaMetaType,
  type OutputSchemaMetaType,
} from "@fastgpt-plugin/sdk-factory";
import z from "zod";
import {
  aiRewrite,
  consumeUsage,
  fullEstimate,
  sendCode,
  verifyCode,
  PEError,
} from "./pe";

const text = (en: string, zh: string) => ({ en, "zh-CN": zh });

type Field = {
  type: z.ZodType;
  title: { en: string; "zh-CN": string };
  description?: { en: string; "zh-CN": string };
  isToolParam?: boolean;
};

// Stable sdk-factory 1.1.0 has no defineInputSchema helper, so build the z.object by hand with meta.
function defineInputSchema<T extends Record<string, Field>>(fields: T) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, f] of Object.entries(fields)) {
    shape[key] = f.type.meta({
      title: f.title.en,
      ...(f.description ? { description: f.description.en } : {}),
      ...(f.isToolParam !== undefined ? { isToolParam: f.isToolParam } : {}),
    } satisfies InputSchemaMetaType);
  }
  return z.object(shape) as unknown as z.ZodObject<{
    [K in keyof T]: T[K]["type"];
  }>;
}
function defineOutputSchema<
  T extends Record<string, Pick<Field, "type" | "title" | "description">>,
>(fields: T) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, f] of Object.entries(fields)) {
    shape[key] = f.type.meta({
      title: f.title.en,
      ...(f.description ? { description: f.description.en } : {}),
    } satisfies OutputSchemaMetaType);
  }
  return z.object(shape) as unknown as z.ZodObject<{
    [K in keyof T]: T[K]["type"];
  }>;
}

const sendCodeHandler = createToolHandler({
  inputSchema: defineInputSchema({
    email: {
      type: z.string().email(),
      title: text("Email", "邮箱"),
      description: text(
        "Your Prompt Efficiently account email",
        "Prompt Efficiently 账号邮箱",
      ),
      isToolParam: false,
    },
  }),
  outputSchema: defineOutputSchema({
    message: { type: z.string(), title: text("Message", "消息") },
  }),
  handler: async (input) => {
    await sendCode(input.email.trim().toLowerCase());
    return {
      message:
        "Sign-in code sent to " + input.email + ". Use the Sign In tool next.",
    };
  },
});

const signInHandler = createToolHandler({
  inputSchema: defineInputSchema({
    email: {
      type: z.string().email(),
      title: text("Email", "邮箱"),
      isToolParam: false,
    },
    code: {
      type: z.string().min(4),
      title: text("Sign-in code", "登录验证码"),
      description: text(
        "The code emailed by Send Sign-in Code",
        "邮件收到的验证码",
      ),
      isToolParam: false,
    },
  }),
  outputSchema: defineOutputSchema({
    sessionToken: {
      type: z.string(),
      title: text("Session token", "会话令牌"),
      description: text(
        "Pass this to Estimate Prompt and Rewrite Prompt",
        "传给估算和改写工具",
      ),
    },
  }),
  handler: async (input) => ({
    sessionToken: await verifyCode(
      input.email.trim().toLowerCase(),
      input.code.trim(),
    ),
  }),
});

const estimateHandler = createToolHandler({
  inputSchema: defineInputSchema({
    sessionToken: {
      type: z.string().min(10),
      title: text("Session token", "会话令牌"),
      isToolParam: false,
    },
    prompt: {
      type: z.string().min(1),
      title: text("Prompt", "提示词"),
      description: text("The prompt text to estimate", "需要估算的提示词"),
      isToolParam: true,
    },
    platform: {
      type: z.string().default("chatgpt"),
      title: text("Platform id", "平台 ID"),
      description: text(
        "For example chatgpt, claude, gemini",
        "例如 chatgpt、claude、gemini",
      ),
      isToolParam: true,
    },
    size: {
      type: z.enum(["small", "medium", "large"]).default("medium"),
      title: text("Task size", "任务规模"),
      isToolParam: true,
    },
    plan: {
      type: z.string().optional(),
      title: text("Plan id (optional)", "套餐 ID（可选）"),
      description: text(
        "For example free, plus or pro",
        "例如 free、plus、pro",
      ),
      isToolParam: false,
    },
  }),
  outputSchema: defineOutputSchema({
    platform: { type: z.string(), title: text("Platform", "平台") },
    plan: { type: z.string(), title: text("Plan", "套餐") },
    taskType: { type: z.string(), title: text("Task type", "任务类型") },
    roughInputTokens: {
      type: z.number(),
      title: text("Rough input tokens", "输入令牌数（约）"),
    },
    estimate: { type: z.string(), title: text("Estimate", "估算") },
    detail: { type: z.string(), title: text("Detail", "详情") },
    verdictText: { type: z.string(), title: text("Verdict", "结论") },
    confidence: { type: z.string(), title: text("Confidence", "可信度") },
    disclaimer: { type: z.string(), title: text("Disclaimer", "免责声明") },
  }),
  handler: async (input) => {
    const plan = (input.plan || "").trim().toLowerCase() || null;
    const result = fullEstimate(input.prompt, input.platform, input.size, plan);
    await consumeUsage(input.sessionToken);
    return result;
  },
});

const rewriteHandler = createToolHandler({
  inputSchema: defineInputSchema({
    sessionToken: {
      type: z.string().min(10),
      title: text("Session token", "会话令牌"),
      isToolParam: false,
    },
    prompt: {
      type: z.string().min(1),
      title: text("Prompt", "提示词"),
      description: text("The prompt text to shorten", "需要缩短的提示词"),
      isToolParam: true,
    },
    confirmAdultAndConsent: {
      type: z.boolean(),
      title: text(
        "I am 18+ and agree to send this text to Prompt Efficiently",
        "我已年满 18 岁，同意将此文本发送给 Prompt Efficiently",
      ),
      description: text(
        "Must be true. The prompt text is sent to promptefficiently.com.",
        "必须为 true。文本会发送到 promptefficiently.com。",
      ),
      isToolParam: false,
    },
  }),
  outputSchema: defineOutputSchema({
    rewrite: { type: z.string(), title: text("Rewrite", "改写结果") },
    unchanged: { type: z.boolean(), title: text("Unchanged", "无变化") },
    warning: { type: z.string(), title: text("Warning", "提示") },
  }),
  handler: async (input) => {
    if (input.confirmAdultAndConsent !== true)
      throw new PEError(
        "Set the confirmation to true to send the prompt text to Prompt Efficiently.",
      );
    const r = await aiRewrite(input.sessionToken, input.prompt, "shorter");
    return {
      rewrite: r.rewrite,
      unchanged: Boolean(r.unchanged),
      warning: r.warning || "",
    };
  },
});

export default defineToolSet({
  manifest: {
    pluginId: "promptEfficiently",
    version: "0.1.0",
    name: { en: "Prompt Efficiently", "zh-CN": "Prompt Efficiently" },
    description: {
      en: "Rough usage estimates for AI prompts and shorter rewrites. Free account, emailed sign-in code. Not affiliated with the AI products it covers.",
      "zh-CN":
        "为 AI 提示词提供粗略用量估算和更短的改写。免费账号，邮件验证码登录。与所涉 AI 产品无关联。",
    },
    versionDescription: { en: "Initial version", "zh-CN": "初始版本" },
    author: "Prompt Efficiently",
    repoUrl:
      "https://github.com/promptefficiently/fastgpt-plugin-promptEfficiently",
    permission: [],
  },
  children: [
    {
      id: "sendCode",
      name: text("Send Sign-in Code", "发送登录验证码"),
      description: text(
        "Email a sign-in code to your Prompt Efficiently account",
        "向账号邮箱发送登录验证码",
      ),
      handler: sendCodeHandler,
    },
    {
      id: "signIn",
      name: text("Sign In", "登录"),
      description: text(
        "Exchange the emailed code for a session token",
        "用验证码换取会话令牌",
      ),
      handler: signInHandler,
    },
    {
      id: "estimate",
      name: text("Estimate Prompt", "估算提示词用量"),
      description: text(
        "Rough, approximate usage estimate for a prompt on an AI platform",
        "估算提示词在某个 AI 平台上的大致用量",
      ),
      handler: estimateHandler,
    },
    {
      id: "rewrite",
      name: text("Rewrite Prompt", "改写提示词"),
      description: text(
        "A shorter rewrite of a prompt that aims to do the same job",
        "生成更短、目标相同的提示词",
      ),
      handler: rewriteHandler,
    },
  ],
});
