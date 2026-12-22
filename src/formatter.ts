import { dirname } from 'node:path';
import * as vscode from 'vscode';
import type { BunClient } from './bun-client';
import { FORMAT_LANGUAGES } from './languages';
import { CONFIG_FILE, isToolConfigured } from './project';
import { getFormatEdits, toAbortSignal } from './text-edits';

/**
 * Registers the formatter only for projects with a [fmt] section. In other projects VS Code does not see a second
 * formatter, so it does not ask the user to choose one.
 */
export class Formatter implements vscode.DocumentFormattingEditProvider, vscode.Disposable {
  private registration?: vscode.Disposable;
  private refreshId = 0;

  constructor(private readonly bun: BunClient) {}

  async refresh() {
    this.refreshId += 1;
    const refreshId = this.refreshId;
    const configFiles = await vscode.workspace.findFiles(`**/${CONFIG_FILE}`, '**/node_modules/**');
    const directories = configFiles.map((uri) => dirname(uri.fsPath));
    const configured = await Promise.all(directories.map((directory) => isToolConfigured(directory, 'fmt')));
    const isStale = refreshId !== this.refreshId;

    if (isStale) {
      return;
    }

    const selector = directories
      .filter((_, index) => configured[index])
      .flatMap((directory) =>
        FORMAT_LANGUAGES.map((language) => ({
          language,
          scheme: 'file',
          pattern: new vscode.RelativePattern(directory, '**/*'),
        })),
      );

    this.registration?.dispose();
    this.registration =
      selector.length > 0 ? vscode.languages.registerDocumentFormattingEditProvider(selector, this) : undefined;
  }

  async provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    _options: vscode.FormattingOptions,
    token: vscode.CancellationToken,
  ): Promise<vscode.TextEdit[]> {
    const isEnabled = vscode.workspace.getConfiguration('bunTidy.format', document).get('enable', true);

    if (!isEnabled) {
      return [];
    }

    const { version } = document;
    const output = await this.bun.format(document, toAbortSignal(token));
    const isStale = document.version !== version;

    return output === undefined || isStale ? [] : getFormatEdits(document, output);
  }

  dispose() {
    this.refreshId += 1;
    this.registration?.dispose();
  }
}
