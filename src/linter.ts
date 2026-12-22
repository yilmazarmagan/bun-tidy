import * as vscode from 'vscode';
import type { BunClient } from './bun-client';
import { LINT_LANGUAGES } from './languages';
import type { LintProblem } from './lint-report';

const TYPING_PAUSE_MS = 300;

export interface LintedProblem {
  problem: LintProblem;
  diagnostic: vscode.Diagnostic;
}

interface LintState {
  timer?: NodeJS.Timeout;
  controller?: AbortController;
  version?: number;
  problems: LintedProblem[];
}

export class Linter implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('bun-tidy');
  private readonly states = new Map<string, LintState>();

  constructor(private readonly bun: BunClient) {}

  /** The problems of the current text. Empty while a newer text waits for its lint run. */
  getProblems(document: vscode.TextDocument): LintedProblem[] {
    const state = this.states.get(document.uri.toString());

    return state?.version === document.version ? state.problems : [];
  }

  lintSoon(document: vscode.TextDocument) {
    const runMode = vscode.workspace.getConfiguration('bunTidy.lint', document).get('run', 'onType');

    if (runMode === 'onType') {
      this.schedule(document, TYPING_PAUSE_MS);
    }
  }

  lintNow(document: vscode.TextDocument) {
    this.schedule(document, 0);
  }

  lintOpenDocuments() {
    vscode.workspace.textDocuments.forEach((document) => this.lintNow(document));
  }

  forget(document: vscode.TextDocument) {
    this.cancel(document);
    this.states.delete(document.uri.toString());
    this.diagnostics.delete(document.uri);
  }

  dispose() {
    this.states.forEach(({ timer, controller }) => {
      clearTimeout(timer);
      controller?.abort();
    });
    this.states.clear();
    this.diagnostics.dispose();
  }

  private schedule(document: vscode.TextDocument, delay: number) {
    const isSupported = document.uri.scheme === 'file' && LINT_LANGUAGES.includes(document.languageId);

    if (!isSupported) {
      return;
    }

    this.cancel(document);

    const controller = new AbortController();
    const state: LintState = this.states.get(document.uri.toString()) ?? { problems: [] };
    state.controller = controller;
    state.timer = setTimeout(() => void this.run(document, state, controller.signal), delay);
    this.states.set(document.uri.toString(), state);
  }

  private async run(document: vscode.TextDocument, state: LintState, signal: AbortSignal) {
    const isEnabled = vscode.workspace.getConfiguration('bunTidy.lint', document).get('enable', true);
    const { version } = document;
    const report = isEnabled ? await this.bun.lint(document, { signal }) : undefined;

    if (signal.aborted) {
      return;
    }

    state.version = version;
    state.problems = (report?.problems ?? []).map((problem) => ({ problem, diagnostic: createDiagnostic(problem) }));
    this.diagnostics.set(
      document.uri,
      state.problems.map(({ diagnostic }) => diagnostic),
    );
  }

  private cancel(document: vscode.TextDocument) {
    const state = this.states.get(document.uri.toString());
    clearTimeout(state?.timer);
    state?.controller?.abort();
  }
}

function createDiagnostic(problem: LintProblem): vscode.Diagnostic {
  const diagnostic = new vscode.Diagnostic(
    new vscode.Range(problem.startLine, problem.startCharacter, problem.endLine, problem.endCharacter),
    problem.message,
    problem.isError ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
  );
  diagnostic.source = 'bun lint';
  diagnostic.code = problem.ruleId ?? undefined;

  if (problem.ruleId?.includes('no-unused')) {
    diagnostic.tags = [vscode.DiagnosticTag.Unnecessary];
  }

  return diagnostic;
}
