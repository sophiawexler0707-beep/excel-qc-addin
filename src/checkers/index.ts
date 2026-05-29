import { Issue, RowResult } from "../core/types";
import { GlossaryEntry, checkGlossary } from "./glossary";
import { checkNumbers } from "./numbers";
import { checkPunctuation } from "./punctuation";
import { checkTags } from "./tags";
import { checkWhitespace } from "./whitespace";

export interface CheckerToggles {
  punct: boolean;
  space: boolean;
  tag: boolean;
  number: boolean;
  glossary: boolean;
}

export interface LocalCheckOutcome {
  result: RowResult;
  numberSuspect: boolean;
}

export function runLocalCheckers(
  zh: string,
  en: string,
  toggles: CheckerToggles,
  glossary: GlossaryEntry[]
): LocalCheckOutcome {
  const issues: Issue[] = [];
  let numberSuspect = false;

  if (toggles.punct) {
    const i = checkPunctuation(zh, en);
    if (i) issues.push(i);
  }
  if (toggles.space) {
    const i = checkWhitespace(zh, en);
    if (i) issues.push(i);
  }
  if (toggles.tag) {
    const i = checkTags(zh, en);
    if (i) issues.push(i);
  }
  if (toggles.number) {
    const { issue } = checkNumbers(zh, en);
    if (issue) {
      issues.push(issue);
      numberSuspect = true;
    }
  }
  if (toggles.glossary && glossary.length) {
    const i = checkGlossary(zh, en, glossary);
    if (i) issues.push(i);
  }
  return { result: { zh, en, issues }, numberSuspect };
}
