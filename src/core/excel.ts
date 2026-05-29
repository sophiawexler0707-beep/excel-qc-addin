import { GlossaryEntry } from "../checkers/glossary";
import {
  ISSUE_LABEL,
  RowResult,
  SEVERITY_FILL,
  mergeSeverity
} from "./types";

export interface SelectionInfo {
  address: string;
  sheetName: string;
  rowCount: number;
  columnCount: number;
  preview: string[][];
}

export async function readSelection(): Promise<SelectionInfo> {
  return Excel.run(async (ctx) => {
    const range = ctx.workbook.getSelectedRange();
    range.load(["address", "rowCount", "columnCount", "values", "worksheet/name"]);
    await ctx.sync();
    const preview = (range.values as unknown[][])
      .slice(0, 3)
      .map((row) => row.map((v) => String(v ?? "")));
    return {
      address: range.address,
      sheetName: range.worksheet.name,
      rowCount: range.rowCount,
      columnCount: range.columnCount,
      preview
    };
  });
}

export async function readSelectionPairs(): Promise<{ zh: string; en: string }[]> {
  return Excel.run(async (ctx) => {
    const range = ctx.workbook.getSelectedRange();
    range.load(["values", "columnCount"]);
    await ctx.sync();
    if (range.columnCount < 2) {
      throw new Error("请选中至少 2 列 (左=中文, 右=英文)");
    }
    const vals = range.values as unknown[][];
    return vals.map((row) => ({
      zh: String(row[0] ?? ""),
      en: String(row[1] ?? "")
    }));
  });
}

export async function readGlossary(sheetName = "Glossary"): Promise<GlossaryEntry[]> {
  return Excel.run(async (ctx) => {
    const sheets = ctx.workbook.worksheets;
    sheets.load("items/name");
    await ctx.sync();
    const found = sheets.items.find(
      (s) => s.name.toLowerCase() === sheetName.toLowerCase()
    );
    if (!found) return [];
    const used = found.getUsedRangeOrNullObject();
    used.load(["values", "rowCount", "columnCount"]);
    await ctx.sync();
    if (used.isNullObject) return [];
    const rows = used.values as unknown[][];
    const start = rows.length && /^(中文|zh|cn)/i.test(String(rows[0][0] ?? "")) ? 1 : 0;
    const out: GlossaryEntry[] = [];
    const cleanCell = (v: unknown): string =>
      String(v ?? "")
        .replace(/[​-‍﻿]/g, "") // 零宽空格/BOM
        .replace(/ /g, " ")              // 不间断空格 → 普通空格
        .trim();
    for (let i = start; i < rows.length; i++) {
      const zh = cleanCell(rows[i][0]);
      const en = cleanCell(rows[i][1]);
      if (zh && en) out.push({ zh, en });
    }
    return out;
  });
}

function sanitizeSheetName(s: string): string {
  return s.replace(/[\\/?*\[\]:]/g, "_").slice(0, 25);
}

function timestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function snippetsFromIssue(en: string, issue: { spans: { start: number; end: number }[] }): string[] {
  const out: string[] = [];
  for (const sp of issue.spans) {
    if (sp.end > sp.start && sp.end <= en.length) {
      out.push(`"${en.slice(sp.start, sp.end)}"`);
    }
  }
  return out;
}

export interface WriteQcDiagnostics {
  fillApplied: number;
  fillFailed: number;
  firstError?: string;
}

export async function writeQcSheet(
  results: RowResult[]
): Promise<{ sheetName: string; diag: WriteQcDiagnostics }> {
  // 阶段 1: 建表 + 写值
  const sheetName = await Excel.run(async (ctx) => {
    const srcSheet = ctx.workbook.worksheets.getActiveWorksheet();
    srcSheet.load("name");
    await ctx.sync();
    const name = `QC_${sanitizeSheetName(srcSheet.name)}_${timestamp()}`;

    const qc = ctx.workbook.worksheets.add(name);
    qc.activate();

    const header = [["中文", "英文", "问题", "建议"]];
    const body = results.map((r) => {
      const problemLines: string[] = [];
      for (const i of r.issues) {
        const snip = snippetsFromIssue(r.en, i);
        const snippetTxt = snip.length ? ` 涉及: ${snip.join(", ")}` : "";
        problemLines.push(`[${ISSUE_LABEL[i.type]}] ${i.message}${snippetTxt}`);
      }
      return [r.zh, r.en, problemLines.join("\n"), r.suggestion ?? ""];
    });
    const all = header.concat(body);

    const writeRange = qc.getRangeByIndexes(0, 0, all.length, 4);
    writeRange.values = all;

    const headerRange = qc.getRangeByIndexes(0, 0, 1, 4);
    headerRange.format.font.bold = true;
    headerRange.format.fill.color = "#D9E1F2";

    qc.getRangeByIndexes(0, 0, all.length, 4).format.wrapText = true;

    qc.getRangeByIndexes(0, 0, 1, 1).format.columnWidth = 200;
    qc.getRangeByIndexes(0, 1, 1, 1).format.columnWidth = 280;
    qc.getRangeByIndexes(0, 2, 1, 1).format.columnWidth = 320;
    qc.getRangeByIndexes(0, 3, 1, 1).format.columnWidth = 240;

    await ctx.sync();
    return name;
  });

  // 阶段 2: 按严重度上色 (英文列 + 问题列)
  const diag: WriteQcDiagnostics = { fillApplied: 0, fillFailed: 0 };

  await Excel.run(async (ctx) => {
    const qc = ctx.workbook.worksheets.getItem(sheetName);

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (!r.issues.length) continue;
      const sev = mergeSeverity(r.issues)!;
      const fillColor = SEVERITY_FILL[sev];
      const rowIdx = i + 1;

      try {
        qc.getRangeByIndexes(rowIdx, 1, 1, 1).format.fill.color = fillColor;
        qc.getRangeByIndexes(rowIdx, 2, 1, 1).format.fill.color = fillColor;
        diag.fillApplied++;
      } catch (e: any) {
        diag.fillFailed++;
        if (!diag.firstError) diag.firstError = `fill row ${rowIdx}: ${e?.message ?? e}`;
      }
    }
    await ctx.sync();
  });

  return { sheetName, diag };
}
