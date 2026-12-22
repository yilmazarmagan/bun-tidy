import * as vscode from 'vscode';
import { BunNotFoundError, resolveBunPath, runBun } from './bun';
import { type LintReport, parseLintReport } from './lint-report';
import { type BunTool, findProjectRoot } from './project';
import type { Status } from './status';

interface RunOptions {
  tool: BunTool;
  document: vscode.TextDocument;
  args: string[];
  /** Exit codes that carry a usable answer. */
  successCodes: number[];
  signal?: AbortSignal;
}

/** Runs bun lint and bun fmt on the text of an open document. Reports each failure and returns undefined. */
export class BunClient {
  constructor(private readonly status: Status) {}

  format(document: vscode.TextDocument, signal?: AbortSignal): Promise<string | undefined> {
    return this.run({
      tool: 'fmt',
      document,
      args: ['--no-script', `--stdin-filepath=${document.fileName}`],
      successCodes: [0],
      signal,
    });
  }

  async lint(
    document: vscode.TextDocument,
    { fix = false, signal }: { fix?: boolean; signal?: AbortSignal } = {},
  ): Promise<LintReport | undefined> {
    const json = await this.run({
      tool: 'lint',
      document,
      args: [
        '--no-script',
        '--stdin',
        `--stdin-filename=${document.fileName}`,
        '--format=json',
        ...(fix ? ['--fix-dry-run'] : []),
      ],
      successCodes: [0, 1],
      signal,
    });

    return json === undefined ? undefined : parseLintReport(json);
  }

  private async run({ tool, document, args, successCodes, signal }: RunOptions): Promise<string | undefined> {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    const cwd = folder && (await findProjectRoot(document.fileName, folder.uri.fsPath, tool));

    if (!cwd) {
      return undefined;
    }

    try {
      const bunPath = resolveBunPath(vscode.workspace.getConfiguration('bunTidy').get('bunPath', ''));
      const { exitCode, stdout, stderr } = await runBun({
        bunPath,
        args: [tool, ...args],
        cwd,
        input: document.getText(),
        signal,
      });

      if (exitCode === null || !successCodes.includes(exitCode)) {
        this.status.reportFailure(tool, document, stderr.trim() || `bun ${tool} stopped without a result.`);
        return undefined;
      }

      this.status.reportSuccess(tool);
      return stdout;
    } catch (error) {
      if (signal?.aborted) {
        return undefined;
      }

      if (error instanceof BunNotFoundError) {
        this.status.reportMissingBun(tool, error.message);
      } else {
        this.status.reportFailure(tool, document, String(error));
      }

      return undefined;
    }
  }
}
