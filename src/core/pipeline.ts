import { CheckerToggles, runLocalCheckers } from "../checkers";
import { readGlossary, readSelectionPairs, writeQcSheet, WriteQcDiagnostics } from "./excel";
import { Issue, RowResult } from "./types";
import { LlmClient, LlmCallStats, LlmConfig, LlmRowInput } from "../llm/client";

export interface PipelineProgress {
  stage: string;
  done: number;
  total: number;
}

export interface SemanticToggles {
  grammar: boolean;
  unnatural: boolean;
  numberAiReview: boolean;
  suggestion: boolean;
}

export interface PipelineOptions {
  toggles: CheckerToggles;
  glossarySheet: string;
  semantic: SemanticToggles;
  llm?: LlmConfig;
  onProgress?: (p: PipelineProgress) => void;
}

export interface PipelineSummary {
  qcSheetName: string;
  rowCount: number;
  issueRowCount: number;
  glossaryCount: number;
  glossaryPreview: string[];
  diag: WriteQcDiagnostics;
  llmStats?: LlmCallStats;
}

const ANY_SEMANTIC = (s: SemanticToggles): boolean =>
  s.grammar || s.unnatural || s.numberAiReview || s.suggestion;

export async function runPipeline(opts: PipelineOptions): Promise<PipelineSummary> {
  const { toggles, glossarySheet, semantic, llm, onProgress } = opts;

  onProgress?.({ stage: "读取选区", done: 0, total: 1 });
  const pairs = await readSelectionPairs();

  onProgress?.({ stage: "读取术语表", done: 0, total: 1 });
  const glossary = toggles.glossary || semantic.suggestion || semantic.unnatural
    ? await readGlossary(glossarySheet)
    : [];

  const results: RowResult[] = [];
  const numberSuspectIds: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const { zh, en } = pairs[i];
    const out = runLocalCheckers(zh, en, toggles, glossary);
    results.push(out.result);
    if (out.numberSuspect) numberSuspectIds.push(i);
    if (i % 25 === 0) onProgress?.({ stage: "本地检查", done: i, total: pairs.length });
  }
  onProgress?.({ stage: "本地检查", done: pairs.length, total: pairs.length });

  // ============ LLM 阶段 ============
  let llmStats: LlmCallStats | undefined;
  const needLlm = ANY_SEMANTIC(semantic);

  if (needLlm) {
    if (!llm?.apiKey) {
      throw new Error("已勾选语义检查,但未配置 API Key");
    }
    onProgress?.({ stage: "调用 LLM", done: 0, total: 1 });

    const numberSuspectSet = new Set(numberSuspectIds);
    const rowsForLlm: LlmRowInput[] = results.map((r, i) => ({
      id: i,
      zh: r.zh,
      en: r.en,
      suspectedNumberIssue: semantic.numberAiReview && numberSuspectSet.has(i)
    }));

    const client = new LlmClient({
      ...llm,
      batchSize: 15,
      concurrency: 3
    });

    const { resultMap, stats } = await client.run(
      rowsForLlm,
      glossary,
      {
        checkGrammar: semantic.grammar,
        checkUnnatural: semantic.unnatural,
        reviewNumberSuspect: semantic.numberAiReview,
        produceSuggestion: semantic.suggestion
      },
      (done, total) => onProgress?.({ stage: "调用 LLM", done, total })
    );
    llmStats = stats;

    // 合并 LLM 结果到 results
    for (let i = 0; i < results.length; i++) {
      const llmRow = resultMap.get(i);
      if (!llmRow) continue;

      if (semantic.suggestion && llmRow.suggestion) {
        results[i].suggestion = llmRow.suggestion;
      }

      const en = results[i].en;
      const localTypes = new Set(results[i].issues.map((x) => x.type));
      const hasGlossaryLocal = localTypes.has("glossary");
      const hasTagLocal = localTypes.has("tag");
      const hasNumberLocal = localTypes.has("number");

      for (const li of llmRow.issues ?? []) {
        // 去重 1: 同类型本地已报 → 跳过 LLM 重复
        if (li.type === "number" && hasNumberLocal && !semantic.numberAiReview) continue;

        // 去重 2: LLM unnatural 不应触及术语/tag/数字主题(prompt 已限定,这里兜底)
        if (li.type === "unnatural") {
          const msg = (li.message + " " + (li.span ?? "")).toLowerCase();
          const overlapsGlossary = hasGlossaryLocal && /术语|terminology|glossary|应译|should be/i.test(li.message);
          const overlapsTag = hasTagLocal && /\||tag|符号|placeholder/i.test(li.message);
          const overlapsNumber = hasNumberLocal && /数字|number/i.test(li.message);
          if (overlapsGlossary || overlapsTag || overlapsNumber) continue;
        }

        const issue: Issue = makeIssueFromLlm(li, en);
        if (issue) results[i].issues.push(issue);
      }

      // 数字 AI 复核: 若本地报了 number 但 LLM 没说 number 是真问题 → 撤销本地误报
      if (semantic.numberAiReview && numberSuspectSet.has(i)) {
        const llmConfirmedNumber = (llmRow.issues ?? []).some((x) => x.type === "number");
        if (!llmConfirmedNumber) {
          results[i].issues = results[i].issues.filter((iss) => iss.type !== "number");
        }
      }

      // 最终去重: 同 type 多条合并 (本地 + LLM 可能都报 number/grammar)
      results[i].issues = dedupIssuesByType(results[i].issues);
    }
  }

  onProgress?.({ stage: "写入 QC 表", done: 0, total: 1 });
  const { sheetName, diag } = await writeQcSheet(results);

  return {
    qcSheetName: sheetName,
    rowCount: results.length,
    issueRowCount: results.filter((r) => r.issues.length).length,
    glossaryCount: glossary.length,
    glossaryPreview: glossary.map((g) => `${g.zh}→${g.en}`),
    diag,
    llmStats
  };
}

function makeIssueFromLlm(
  li: { type: "grammar" | "unnatural" | "number"; span?: string; message: string },
  en: string
): Issue {
  const spans = li.span ? findSpan(en, li.span) : [];
  // unnatural = 一般(蓝),其余 = 严重(黄)
  const severity = li.type === "unnatural" ? "blue" : "yellow";
  return {
    type: li.type,
    message: li.message,
    severity,
    spans,
    redText: false
  };
}

function findSpan(en: string, span: string): { start: number; end: number }[] {
  const idx = en.indexOf(span);
  if (idx < 0) return [];
  return [{ start: idx, end: idx + span.length }];
}

function dedupIssuesByType(issues: Issue[]): Issue[] {
  const byType = new Map<string, Issue>();
  for (const iss of issues) {
    const exist = byType.get(iss.type);
    if (!exist) {
      byType.set(iss.type, { ...iss });
      continue;
    }
    // 合并 message (去重短句),并集 spans,severity 取严重
    const msgs = new Set(
      (exist.message + "；" + iss.message)
        .split(/[;；]/)
        .map((s) => s.trim())
        .filter(Boolean)
    );
    exist.message = Array.from(msgs).join("；");
    exist.spans = [...exist.spans, ...iss.spans];
    if (iss.severity === "yellow") exist.severity = "yellow";
    exist.redText = exist.redText || iss.redText;
  }
  return Array.from(byType.values());
}
