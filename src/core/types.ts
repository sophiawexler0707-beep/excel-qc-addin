export type IssueType =
  | "punct"      // 半角标点
  | "space"      // 多余空格
  | "tag"        // tag 不匹配
  | "number"     // 数字不一致
  | "glossary"   // 术语不一致
  | "typo"       // 拼写 (M2.5)
  | "grammar"    // 语法 (LLM)
  | "unnatural"; // 不自然表述 (LLM)

export type Severity = "yellow" | "blue";

export interface Span {
  start: number;
  end: number;
}

export interface Issue {
  type: IssueType;
  message: string;
  severity: Severity;
  spans: Span[];
  redText: boolean;
}

export interface RowResult {
  zh: string;
  en: string;
  issues: Issue[];
  suggestion?: string;
}

export const ISSUE_LABEL: Record<IssueType, string> = {
  punct: "半角标点",
  space: "多余空格",
  tag: "tag 不匹配",
  number: "数字不一致",
  glossary: "术语不一致",
  typo: "拼写错误",
  grammar: "语法错误",
  unnatural: "不自然表述"
};

export const SEVERITY_FILL: Record<Severity, string> = {
  yellow: "#FFF2CC", // 严重: 标点/空格/tag/数字/术语/typo/语法
  blue: "#D6E6F5"    // 一般: 不自然表述
};

export function mergeSeverity(issues: Issue[]): Severity | null {
  if (!issues.length) return null;
  // 严重(yellow)优先级高于一般(blue) — 任一严重则整格黄
  return issues.some((i) => i.severity === "yellow") ? "yellow" : "blue";
}

export function mergeSpans(spans: Span[]): Span[] {
  if (spans.length <= 1) return spans;
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const last = out[out.length - 1];
    const cur = sorted[i];
    if (cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      out.push(cur);
    }
  }
  return out;
}
