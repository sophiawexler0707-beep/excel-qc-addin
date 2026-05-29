import { Issue, Span } from "../core/types";

// 英文译文中不应出现的全角标点
const FULLWIDTH_RE = /[，。！？；：""''（）【】《》、…—]/g;

export function checkPunctuation(_zh: string, en: string): Issue | null {
  const spans: Span[] = [];
  let m: RegExpExecArray | null;
  FULLWIDTH_RE.lastIndex = 0;
  while ((m = FULLWIDTH_RE.exec(en))) {
    spans.push({ start: m.index, end: m.index + m[0].length });
  }
  if (!spans.length) return null;
  return {
    type: "punct",
    message: `英文中出现全角标点: ${spans.map((s) => en.slice(s.start, s.end)).join(" ")}`,
    severity: "yellow",
    spans,
    redText: true
  };
}
