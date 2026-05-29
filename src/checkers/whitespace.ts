import { Issue, Span } from "../core/types";

export function checkWhitespace(_zh: string, en: string): Issue | null {
  const spans: Span[] = [];
  const issues: string[] = [];

  // 1. 连续多个空格
  const multi = /  +/g;
  let m: RegExpExecArray | null;
  while ((m = multi.exec(en))) {
    spans.push({ start: m.index, end: m.index + m[0].length });
    issues.push("连续空格");
  }

  // 2. 首尾空白
  if (/^\s+/.test(en)) {
    spans.push({ start: 0, end: en.match(/^\s+/)![0].length });
    issues.push("行首空白");
  }
  if (/\s+$/.test(en)) {
    const t = en.match(/\s+$/)![0];
    spans.push({ start: en.length - t.length, end: en.length });
    issues.push("行尾空白");
  }

  // 3. 标点前空格 (如 "hello ," "world .")
  const spaceBeforePunct = / +([,.;:!?])/g;
  while ((m = spaceBeforePunct.exec(en))) {
    spans.push({ start: m.index, end: m.index + m[0].length - 1 });
    issues.push(`标点前空格 (${m[1]})`);
  }

  if (!spans.length) return null;
  return {
    type: "space",
    message: `空格问题: ${[...new Set(issues)].join(", ")}`,
    severity: "yellow",
    spans,
    redText: false
  };
}
