export interface LintFix {
  range: [start: number, end: number];
  text: string;
}

export interface LintSuggestion {
  desc: string;
  fix: LintFix;
}

interface LintMessage {
  ruleId: string | null;
  severity: 1 | 2;
  message: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  fix?: LintFix;
  suggestions?: LintSuggestion[];
}

interface LintFileResult {
  messages: LintMessage[];
  output?: string;
}

/** A lint problem with zero-based positions, as VS Code uses them. */
export interface LintProblem {
  ruleId: string | null;
  isError: boolean;
  message: string;
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
  fix?: LintFix;
  suggestions: LintSuggestion[];
}

export interface LintReport {
  problems: LintProblem[];
  /** The full text after the safe fixes, when a fix changed the text. */
  fixedText?: string;
}

export function parseLintReport(json: string): LintReport {
  const [result] = JSON.parse(json) as LintFileResult[];

  if (!result) {
    return { problems: [] };
  }

  return { problems: result.messages.flatMap(mapProblem), fixedText: result.output };
}

function mapProblem(message: LintMessage): LintProblem[] {
  // A message without a position is about the file, for example "File ignored".
  if (message.line === undefined) {
    return [];
  }

  const startLine = Math.max(message.line - 1, 0);
  const startCharacter = Math.max((message.column ?? 1) - 1, 0);

  return [
    {
      ruleId: message.ruleId,
      isError: message.severity === 2,
      message: message.message,
      startLine,
      startCharacter,
      endLine: message.endLine === undefined ? startLine : message.endLine - 1,
      endCharacter: message.endColumn === undefined ? startCharacter + 1 : message.endColumn - 1,
      fix: message.fix,
      suggestions: message.suggestions ?? [],
    },
  ];
}
