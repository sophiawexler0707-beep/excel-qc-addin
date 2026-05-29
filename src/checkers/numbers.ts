import { Issue, Span } from "../core/types";

// 提取阿拉伯数字、百分比、带千分位的数字
const NUM_RE = /\d+(?:[.,]\d+)*%?/g;

const CN_NUM_WORDS: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5,
  六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 百: 100, 千: 1000, 万: 10000, 亿: 100000000
};
const EN_NUM_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10
};

function extractArabic(s: string): string[] {
  return (s.match(NUM_RE) ?? []).map((x) => x.replace(/,/g, ""));
}

function extractEnglishWordNums(s: string): string[] {
  const out: string[] = [];
  const re = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(String(EN_NUM_WORDS[m[1].toLowerCase()]));
  return out;
}

function extractChineseSimpleNums(s: string): string[] {
  // 仅处理一/二/.../十 等单字（粗筛，复杂中文数字交给 LLM 复核）
  const out: string[] = [];
  for (const ch of s) {
    if (ch in CN_NUM_WORDS && CN_NUM_WORDS[ch] < 11) out.push(String(CN_NUM_WORDS[ch]));
  }
  return out;
}

export interface NumberIssueDetail {
  zhNums: string[];
  enNums: string[];
  missing: string[];
  extra: string[];
}

export function checkNumbers(zh: string, en: string): { issue: Issue | null; detail: NumberIssueDetail } {
  const zhArabic = extractArabic(zh);
  const zhWords = extractChineseSimpleNums(zh);
  const enArabic = extractArabic(en);
  const enWords = extractEnglishWordNums(en);

  const zhAll = [...zhArabic, ...zhWords];
  const enAll = [...enArabic, ...enWords];

  const zhCount = new Map<string, number>();
  const enCount = new Map<string, number>();
  for (const x of zhAll) zhCount.set(x, (zhCount.get(x) ?? 0) + 1);
  for (const x of enAll) enCount.set(x, (enCount.get(x) ?? 0) + 1);

  const missing: string[] = [];
  const extra: string[] = [];
  for (const [n, c] of zhCount) {
    const ec = enCount.get(n) ?? 0;
    if (ec < c) missing.push(`${n}×${c - ec}`);
  }
  for (const [n, c] of enCount) {
    const zc = zhCount.get(n) ?? 0;
    if (zc < c) extra.push(`${n}×${c - zc}`);
  }

  const detail = { zhNums: zhAll, enNums: enAll, missing, extra };

  if (!missing.length && !extra.length) return { issue: null, detail };

  // 在英文中高亮所有出现的数字 (粗略)
  const spans: Span[] = [];
  let m: RegExpExecArray | null;
  NUM_RE.lastIndex = 0;
  while ((m = NUM_RE.exec(en))) {
    spans.push({ start: m.index, end: m.index + m[0].length });
  }

  const msgs: string[] = [];
  if (missing.length) msgs.push(`英文缺失数字: ${missing.join(", ")}`);
  if (extra.length) msgs.push(`英文多余数字: ${extra.join(", ")}`);

  return {
    issue: {
      type: "number",
      message: `数字疑似不一致 — ${msgs.join("; ")}`,
      severity: "yellow",
      spans,
      redText: false
    },
    detail
  };
}
