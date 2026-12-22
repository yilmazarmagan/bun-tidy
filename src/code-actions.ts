import * as vscode from 'vscode';
import type { BunClient } from './bun-client';
import type { LintedProblem, Linter } from './linter';
import type { LintFix } from './lint-report';
import { getTextEdits, toAbortSignal } from './text-edits';

const FIX_ALL_KIND = vscode.CodeActionKind.SourceFixAll.append('bunTidy');

export class CodeActions implements vscode.CodeActionProvider {
  static readonly metadata: vscode.CodeActionProviderMetadata = {
    providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, FIX_ALL_KIND],
  };

  constructor(
    private readonly bun: BunClient,
    private readonly linter: Linter,
  ) {}

  async provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range,
    context: vscode.CodeActionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeAction[]> {
    const isFixAllRequested = context.only?.contains(FIX_ALL_KIND) ?? false;

    if (isFixAllRequested) {
      const edit = await this.getFixAllEdit(document, toAbortSignal(token));
      return edit ? [createAction('Fix all bun lint problems', FIX_ALL_KIND, edit)] : [];
    }

    return this.linter
      .getProblems(document)
      .filter(({ diagnostic }) => diagnostic.range.intersection(range))
      .flatMap((linted) => createQuickFixes(document, linted));
  }

  async fixAll(document: vscode.TextDocument) {
    const edit = await this.getFixAllEdit(document);

    if (edit) {
      await vscode.workspace.applyEdit(edit);
    }
  }

  private async getFixAllEdit(document: vscode.TextDocument, signal?: AbortSignal) {
    const isEnabled = vscode.workspace.getConfiguration('bunTidy.lint', document).get('enable', true);

    if (!isEnabled) {
      return undefined;
    }

    const { version } = document;
    const report = await this.bun.lint(document, { fix: true, signal });
    const isStale = document.version !== version;

    if (report?.fixedText === undefined || isStale) {
      return undefined;
    }

    const edit = new vscode.WorkspaceEdit();
    edit.set(document.uri, getTextEdits(document, report.fixedText));

    return edit;
  }
}

function createQuickFixes(document: vscode.TextDocument, { problem, diagnostic }: LintedProblem): vscode.CodeAction[] {
  const createFix = (title: string, { range: [start, end], text }: LintFix, isPreferred: boolean) => {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text);

    const action = createAction(title, vscode.CodeActionKind.QuickFix, edit);
    action.diagnostics = [diagnostic];
    action.isPreferred = isPreferred;

    return action;
  };

  return [
    ...(problem.fix ? [createFix(`Fix this ${problem.ruleId ?? 'lint'} problem`, problem.fix, true)] : []),
    ...problem.suggestions.map(({ desc, fix }) => createFix(desc, fix, false)),
  ];
}

function createAction(title: string, kind: vscode.CodeActionKind, edit: vscode.WorkspaceEdit): vscode.CodeAction {
  const action = new vscode.CodeAction(title, kind);
  action.edit = edit;

  return action;
}
