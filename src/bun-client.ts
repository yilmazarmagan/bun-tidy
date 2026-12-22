import * as vscode from 'vscode';
import { BunNotFoundError, resolveBunPath, runBun } from './bun';
import { findDocumentProject } from './document-project';
import { type LintReport, parseLintReport } from './lint-report';
import type { BunTool } from './project';
import type { Status } from './status';

interface RunOptions<T> {
  tool: BunTool;
  document: vscode.TextDocument;
  args: string[];
  /** Exit codes that carry a usable answer. */
  successCodes: number[];
  parse: (stdout: string) => T;
  /** The result in some words, for the output channel. */
  summarize: (result: T) => string;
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
      parse: (stdout) => stdout,
      summarize: (text) => (text === document.getText() ? 'no changes' : 'formatted'),
      signal,
    });
  }

  lint(
    document: vscode.TextDocument,
    { fix = false, signal }: { fix?: boolean; signal?: AbortSignal } = {},
  ): Promise<LintReport | undefined> {
    return this.run({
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
      parse: parseLintReport,
      summarize: ({ problems }) => (problems.length === 1 ? '1 problem' : `${problems.length} problems`),
      signal,
    });
  }

  private async run<T>({
    tool,
    document,
    args,
    successCodes,
    parse,
    summarize,
    signal,
  }: RunOptions<T>): Promise<T | undefined> {
    const cwd = await findDocumentProject(document, tool);

    if (!cwd) {
      return undefined;
    }

    const start = performance.now();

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

      const result = parse(stdout);
      const duration = Math.round(performance.now() - start);
      this.status.reportSuccess(tool, document, `${summarize(result)} (${duration} ms)`);

      return result;
    } catch (error) {
      if (signal?.aborted) {
        return undefined;
      }

      if (error instanceof BunNotFoundError) {
        this.status.reportMissingBun(tool, document, error.message);
      } else {
        this.status.reportFailure(tool, document, String(error));
      }

      return undefined;
    }
  }
}
