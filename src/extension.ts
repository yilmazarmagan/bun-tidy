import * as vscode from 'vscode';
import { BunClient } from './bun-client';
import { CodeActions } from './code-actions';
import { Formatter } from './formatter';
import { LINT_LANGUAGES } from './languages';
import { Linter } from './linter';
import { CONFIG_FILE } from './project';
import { Status } from './status';

export async function activate(context: vscode.ExtensionContext) {
  const status = new Status(String(context.extension.packageJSON.version));
  const bun = new BunClient(status);
  const linter = new Linter(bun);
  const formatter = new Formatter(bun);
  const codeActions = new CodeActions(bun, linter);
  const configWatcher = vscode.workspace.createFileSystemWatcher(`**/${CONFIG_FILE}`);

  const refresh = async () => {
    linter.lintOpenDocuments();
    await Promise.all([formatter.refresh(), status.reset()]);
  };

  context.subscriptions.push(
    status,
    linter,
    formatter,
    configWatcher,
    configWatcher.onDidCreate(refresh),
    configWatcher.onDidChange(refresh),
    configWatcher.onDidDelete(refresh),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('bunTidy')) {
        linter.lintOpenDocuments();
        void status.reset();
      }
    }),
    vscode.window.onDidChangeActiveTextEditor(() => status.refresh()),
    vscode.workspace.onDidOpenTextDocument((document) => linter.lintNow(document)),
    vscode.workspace.onDidSaveTextDocument((document) => linter.lintNow(document)),
    vscode.workspace.onDidCloseTextDocument((document) => {
      linter.forget(document);
      status.forget(document);
    }),
    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      if (contentChanges.length > 0) {
        linter.lintSoon(document);
      }
    }),
    vscode.languages.registerCodeActionsProvider(
      LINT_LANGUAGES.map((language) => ({ language, scheme: 'file' })),
      codeActions,
      CodeActions.metadata,
    ),
    vscode.commands.registerCommand('bunTidy.showOutput', () => status.show()),
    vscode.commands.registerCommand('bunTidy.fixAll', async () => {
      const document = vscode.window.activeTextEditor?.document;

      if (document) {
        await codeActions.fixAll(document);
      }
    }),
  );

  await refresh();
}
