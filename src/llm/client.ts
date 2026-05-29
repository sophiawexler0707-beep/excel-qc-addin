import { GlossaryEntry } from "../checkers/glossary";

export interface LlmRowInput {
  id: number;
  zh: string;
  en: string;
  suspectedNumberIssue?: boolean;
}

export interface LlmTask {
  checkGrammar: boolean;
  checkUnnatural: boolean;
  reviewNumberSuspect: boolean;
  produceSuggestion: boolean;
}

export interface LlmIssue {
  type: "grammar" | "unnatural" | "number";
  span?: string;
  message: string;
}

export interface LlmRowResult {
  id: number;
  issues: LlmIssue[];
  suggestion?: string;
}

export type LlmProvider = "anthropic" | "openai";

export interface LlmConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  proxyUrl?: string; // 若设置,所有请求经此 URL 转发(POST body 包含 upstream/headers/body)
}

async function sendRequest(
  cfg: LlmConfig,
  upstream: string,
  headers: Record<string, string>,
  bodyObj: any
): Promise<{ status: number; raw: string }> {
  const proxy = cfg.proxyUrl?.trim();
  if (proxy) {
    const resp = await fetch(proxy, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ upstream, headers, body: bodyObj })
    });
    const raw = await resp.text();
    return { status: resp.status, raw };
  }
  const resp = await fetch(upstream, {
    method: "POST",
    headers,
    body: JSON.stringify(bodyObj)
  });
  const raw = await resp.text();
  return { status: resp.status, raw };
}

const SYSTEM = `你是中英翻译质检员。你将收到若干"中文→英文"翻译行,需要做以下检查并返回 JSON。

【检查类型严格定义】
- grammar: 仅英文语法/拼写错误 (动词时态、单复数、冠词、拼写)
- unnatural: 仅"语法正确但不地道、母语者不会这么说"的表达问题。绝对不要在此类型下报告标点、空格、术语、数字、tag 等其他问题。
- number: 仅当 suspectedNumberIssue=1 且经判断中英数字差异确为真问题时报告。

【输出规则】
- message 字段必须用中文,简洁说明问题
- 不要重复其他类型的问题。术语错误由本地引擎处理,不要在 unnatural 中重复报告
- 严格返回 JSON,不要 markdown 代码块,不要解释

【任务】对每行检查指定的类型,并在 produceSuggestion 时给出修正后的完整英文译文(贴合术语表)`;

function buildUserPrompt(
  rows: LlmRowInput[],
  glossary: GlossaryEntry[],
  task: LlmTask
): string {
  const glossaryText = glossary.length
    ? `术语表 (中→英):\n${glossary.map((g) => `- ${g.zh} → ${g.en}`).join("\n")}`
    : "(无术语表)";

  const taskFlags = [
    task.checkGrammar ? "grammar" : null,
    task.checkUnnatural ? "unnatural" : null,
    task.reviewNumberSuspect ? "number_review" : null,
    task.produceSuggestion ? "suggestion" : null
  ].filter(Boolean).join(", ");

  const rowsText = rows
    .map(
      (r) =>
        `id=${r.id}|zh=${JSON.stringify(r.zh)}|en=${JSON.stringify(r.en)}|numSuspect=${r.suspectedNumberIssue ? 1 : 0}`
    )
    .join("\n");

  return `${glossaryText}

任务: ${taskFlags}

待检查 (${rows.length} 行):
${rowsText}

返回严格 JSON:
{"results":[{"id":1,"issues":[{"type":"grammar|unnatural|number","span":"...","message":"..."}],"suggestion":"..."}]}
- issues 数组可为空
- suggestion 仅当任务含 suggestion 时返回,否则省略
- number 类型 issue 仅在 numSuspect=1 且经判断确为真问题时返回`;
}

export interface TestKeyResult {
  ok: boolean;
  status: number;
  message: string;
  keyPreview: string;
}

function keyPreview(key: string): string {
  if (!key) return "(空)";
  return `${key.slice(0, 8)}...${key.slice(-4)} (len=${key.length})`;
}

async function callAnthropic(
  cfg: LlmConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number
): Promise<{ text: string; inputTokens: number; outputTokens: number; status: number; raw?: string }> {
  const url = (cfg.baseUrl?.trim() || "https://api.anthropic.com") + "/v1/messages";
  const { status, raw } = await sendRequest(
    cfg,
    url,
    {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey.trim(),
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    {
      model: cfg.model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }]
    }
  );
  if (status < 200 || status >= 300) return { text: "", inputTokens: 0, outputTokens: 0, status, raw };
  const json = JSON.parse(raw);
  return {
    text: json?.content?.[0]?.text ?? "",
    inputTokens: json?.usage?.input_tokens ?? 0,
    outputTokens: json?.usage?.output_tokens ?? 0,
    status
  };
}

async function callOpenAI(
  cfg: LlmConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  jsonMode = true
): Promise<{ text: string; inputTokens: number; outputTokens: number; status: number; raw?: string }> {
  const base = cfg.baseUrl?.trim() || "https://api.openai.com/v1";
  const url = base.replace(/\/+$/, "") + "/chat/completions";
  const body: any = {
    model: cfg.model,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ]
  };
  if (jsonMode) body.response_format = { type: "json_object" };

  const { status, raw } = await sendRequest(
    cfg,
    url,
    {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey.trim()}`
    },
    body
  );
  if (status < 200 || status >= 300) return { text: "", inputTokens: 0, outputTokens: 0, status, raw };
  const json = JSON.parse(raw);
  return {
    text: json?.choices?.[0]?.message?.content ?? "",
    inputTokens: json?.usage?.prompt_tokens ?? 0,
    outputTokens: json?.usage?.completion_tokens ?? 0,
    status
  };
}

export async function testApiKey(cfg: LlmConfig): Promise<TestKeyResult> {
  const key = cfg.apiKey.trim();
  const preview = keyPreview(key);
  if (!key) return { ok: false, status: 0, message: "API Key 为空", keyPreview: preview };
  if (/\s/.test(cfg.apiKey)) {
    return {
      ok: false, status: 0,
      message: "原始 Key 含空格/换行,请重新粘贴",
      keyPreview: preview
    };
  }

  try {
    let r;
    if (cfg.provider === "anthropic") {
      r = await callAnthropic(cfg, "你是测试助手。", "ping", 16);
    } else {
      // OpenAI 兼容: 测试时关闭 jsonMode (有些服务要求 messages 必须含 'json' 字样)
      r = await callOpenAI(cfg, "你是测试助手。", "ping", 16, false);
    }
    if (r.status >= 200 && r.status < 300) {
      return { ok: true, status: r.status, message: "OK", keyPreview: preview };
    }
    return {
      ok: false,
      status: r.status,
      message: (r.raw ?? "").slice(0, 300),
      keyPreview: preview
    };
  } catch (e: any) {
    return { ok: false, status: 0, message: `网络错误: ${e?.message ?? e}`, keyPreview: preview };
  }
}

export interface LlmCallStats {
  batches: number;
  rows: number;
  inputTokens: number;
  outputTokens: number;
  errors: string[];
}

export interface LlmClientOptions extends LlmConfig {
  batchSize?: number;
  concurrency?: number;
}

export class LlmClient {
  constructor(private opts: LlmClientOptions) {}

  async checkBatch(
    rows: LlmRowInput[],
    glossary: GlossaryEntry[],
    task: LlmTask
  ): Promise<{ results: LlmRowResult[]; inputTokens: number; outputTokens: number }> {
    const userPrompt = buildUserPrompt(rows, glossary, task);
    const fn = this.opts.provider === "anthropic" ? callAnthropic : callOpenAI;
    const r = await fn(this.opts, SYSTEM, userPrompt, 4096);
    if (r.status < 200 || r.status >= 300) {
      throw new Error(`LLM HTTP ${r.status}: ${(r.raw ?? "").slice(0, 200)}`);
    }
    const parsed = this.extractJson(r.text);
    return {
      results: parsed.results ?? [],
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens
    };
  }

  private extractJson(text: string): { results?: LlmRowResult[] } {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const raw = fenced ? fenced[1] : text;
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return {};
    try {
      return JSON.parse(m[0]);
    } catch {
      return {};
    }
  }

  async run(
    rows: LlmRowInput[],
    glossary: GlossaryEntry[],
    task: LlmTask,
    onProgress?: (done: number, total: number) => void
  ): Promise<{ resultMap: Map<number, LlmRowResult>; stats: LlmCallStats }> {
    const batchSize = this.opts.batchSize ?? 15;
    const batches: LlmRowInput[][] = [];
    for (let i = 0; i < rows.length; i += batchSize) {
      batches.push(rows.slice(i, i + batchSize));
    }

    const stats: LlmCallStats = {
      batches: batches.length,
      rows: rows.length,
      inputTokens: 0,
      outputTokens: 0,
      errors: []
    };
    const resultMap = new Map<number, LlmRowResult>();

    const concurrency = this.opts.concurrency ?? 3;
    let cursor = 0;
    let done = 0;

    const worker = async () => {
      while (cursor < batches.length) {
        const idx = cursor++;
        const batch = batches[idx];
        try {
          const { results, inputTokens, outputTokens } = await this.checkBatch(
            batch, glossary, task
          );
          stats.inputTokens += inputTokens;
          stats.outputTokens += outputTokens;
          for (const r of results) resultMap.set(r.id, r);
        } catch (e: any) {
          stats.errors.push(`batch ${idx}: ${e?.message ?? e}`);
        }
        done++;
        onProgress?.(done, batches.length);
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, batches.length) }, worker)
    );

    return { resultMap, stats };
  }
}
