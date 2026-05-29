import { Issue, Span } from "../core/types";

// 1. 经典 placeholder/标签
const STRUCT_RE = /<[^>]+>|\{[^}]+\}|\[\[[^\]]+\]\]|%(?:\d+\$)?[sdif]|\\[nt]/g;

// 2. 单字符特殊符号 (计数比对)
//    每行允许出现的特殊符号集合,中英应数量一致
const SYMBOL_CHARS = ["|", "/", "\\", "*", "#", "@", "^", "~", "•", "·"];

function extractStructTags(s: string): string[] {
  return s.match(STRUCT_RE) ?? [];
}

function countMap(arr: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of arr) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

function countSymbols(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const ch of SYMBOL_CHARS) {
    let n = 0;
    for (const c of s) if (c === ch) n++;
    if (n > 0) m.set(ch, n);
  }
  return m;
}

export function checkTags(zh: string, en: string): Issue | null {
  // 结构化 tag
  const zhTags = countMap(extractStructTags(zh));
  const enTags = countMap(extractStructTags(en));
  // 特殊符号
  const zhSym = countSymbols(zh);
  const enSym = countSymbols(en);

  const missing: string[] = [];
  const extra: string[] = [];

  const merge = (z: Map<string, number>, e: Map<string, number>) => {
    for (const [k, c] of z) {
      const ec = e.get(k) ?? 0;
      if (ec < c) missing.push(`${k}×${c - ec}`);
    }
    for (const [k, c] of e) {
      const zc = z.get(k) ?? 0;
      if (zc < c) extra.push(`${k}×${c - zc}`);
    }
  };
  merge(zhTags, enTags);
  merge(zhSym, enSym);

  if (!missing.length && !extra.length) return null;

  // 在英文中高亮多余的结构 tag
  const spans: Span[] = [];
  const re = new RegExp(STRUCT_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(en))) {
    if ((zhTags.get(m[0]) ?? 0) < (enTags.get(m[0]) ?? 0)) {
      spans.push({ start: m.index, end: m.index + m[0].length });
    }
  }

  const msgs: string[] = [];
  if (missing.length) msgs.push(`英文缺失: ${missing.join(", ")}`);
  if (extra.length) msgs.push(`英文多余: ${extra.join(", ")}`);

  return {
    type: "tag",
    message: `标签/符号不匹配 — ${msgs.join("; ")}`,
    severity: "yellow",
    spans,
    redText: false
  };
}
