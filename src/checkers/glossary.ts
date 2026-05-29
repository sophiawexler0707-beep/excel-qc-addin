import { Issue } from "../core/types";

export interface GlossaryEntry {
  zh: string;
  en: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 在 zh 中找出 term 所有出现位置，过滤掉落在已占用区间内的命中
function findUnusedOccurrences(
  zh: string,
  term: string,
  used: Array<{ start: number; end: number }>
): Array<{ start: number; end: number }> {
  const hits: Array<{ start: number; end: number }> = [];
  if (!term) return hits;
  let from = 0;
  while (from <= zh.length - term.length) {
    const idx = zh.indexOf(term, from);
    if (idx < 0) break;
    const end = idx + term.length;
    const overlapped = used.some((u) => idx < u.end && end > u.start);
    if (!overlapped) hits.push({ start: idx, end });
    from = idx + 1;
  }
  return hits;
}

export function checkGlossary(zh: string, en: string, glossary: GlossaryEntry[]): Issue | null {
  // 按中文长度降序，长术语优先
  const sorted = [...glossary]
    .filter((g) => g.zh && g.en)
    .sort((a, b) => b.zh.length - a.zh.length);

  const used: Array<{ start: number; end: number }> = [];
  const violations: { zh: string; expected: string }[] = [];
  const matched: { zh: string; expected: string }[] = [];

  for (const { zh: gzh, en: gen } of sorted) {
    const hits = findUnusedOccurrences(zh, gzh, used);
    if (!hits.length) continue;

    // 占用命中区间，防止短术语再次匹配同一文本
    for (const h of hits) used.push(h);

    matched.push({ zh: gzh, expected: gen });

    const re = new RegExp(`\\b${escapeRegExp(gen)}\\b`, "i");
    if (!re.test(en)) violations.push({ zh: gzh, expected: gen });
  }

  if (!violations.length) return null;

  const message =
    "术语不一致: " +
    violations.map((v) => `「${v.zh}」应译为「${v.expected}」`).join("; ") +
    (matched.length > violations.length
      ? ` (已匹配术语: ${matched.map((m) => m.zh).join(", ")})`
      : "");

  return {
    type: "glossary",
    message,
    severity: "yellow",
    spans: [],
    redText: false
  };
}
