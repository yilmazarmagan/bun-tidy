import * as vscode from 'vscode';
import { findDocumentProject } from './document-project';
import { FORMAT_LANGUAGES, LINT_LANGUAGES } from './languages';
import type { BunTool } from './project';
import { getStatusView } from './status-view';

const TOOLS: { tool: BunTool; setting: string; languages: string[] }[] = [
  { tool: 'lint', setting: 'lint.enable', languages: LINT_LANGUAGES },
  { tool: 'fmt', setting: 'format.enable', languages: FORMAT_LANGUAGES },
];

/** The output channel and the status bar entry, which shows the tools of the active file. */
export class Status implements vscode.Disposable {
  private readonly output = vscode.window.createOutputChannel('Bun Tidy', { log: true });
  private readonly item = vscode.window.createStatusBarItem('bunTidy.status', vscode.StatusBarAlignment.Right, 100);
  private readonly failures = new Map<string, Map<BunTool, string>>();
  private tools: BunTool[] = [];
  private refreshId = 0;
  private isMissingBunShown = false;

  constructor(version: string) {
    this.output.info(`Bun Tidy ${version} started`);
    this.item.name = 'Bun Tidy';
    this.item.command = 'bunTidy.showOutput';
  }

  /** Finds the tools of the active file again, after a change of the editor or of the configuration. */
  async refresh() {
    this.refreshId += 1;
    const refreshId = this.refreshId;
    const document = vscode.window.activeTextEditor?.document;
    const tools = document ? await findTools(document) : [];

    if (refreshId === this.refreshId) {
      this.tools = tools;
      this.update();
    }
  }

  reportSuccess(tool: BunTool, document: vscode.TextDocument, summary: string) {
    this.output.info(`bun ${tool} ${vscode.workspace.asRelativePath(document.uri)}: ${summary}`);
    this.failures.get(document.uri.toString())?.delete(tool);
    this.update();
  }

  reportFailure(tool: BunTool, document: vscode.TextDocument, details: string) {
    this.output.error(`bun ${tool} failed for ${document.fileName}\n${details}`);
    this.setFailure(tool, document, details.match(/^error: .*$/m)?.[0] ?? `bun ${tool} failed`);
  }

  reportMissingBun(tool: BunTool, document: vscode.TextDocument, message: string) {
    this.output.error(message);
    this.setFailure(tool, document, message);

    if (!this.isMissingBunShown) {
      this.isMissingBunShown = true;
      void this.showMissingBun(message);
    }
  }

  forget(document: vscode.TextDocument) {
    this.failures.delete(document.uri.toString());
  }

  /** The old failures do not apply after a change of the configuration. */
  async reset() {
    this.failures.clear();
    await this.refresh();
  }

  show() {
    this.output.show();
  }

  dispose() {
    this.refreshId += 1;
    this.item.dispose();
    this.output.dispose();
  }

  private setFailure(tool: BunTool, document: vscode.TextDocument, failure: string) {
    const key = document.uri.toString();
    this.failures.set(key, (this.failures.get(key) ?? new Map<BunTool, string>()).set(tool, failure));
    this.update();
  }

  private async showMissingBun(message: string) {
    const openSettings = 'Open Settings';
    const answer = await vscode.window.showErrorMessage(`Bun Tidy: ${message}`, openSettings);

    if (answer === openSettings) {
      await vscode.commands.executeCommand('workbench.action.openSettings', 'bunTidy.bunPath');
    }
  }

  private update() {
    const key = vscode.window.activeTextEditor?.document.uri.toString() ?? '';
    const view = getStatusView(this.tools, this.failures.get(key) ?? new Map());

    if (!view) {
      this.item.hide();
      return;
    }

    this.item.text = view.text;
    this.item.tooltip = view.tooltip;
    this.item.backgroundColor = view.isFailed ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
    this.item.show();
  }
}

async function findTools(document: vscode.TextDocument): Promise<BunTool[]> {
  const settings = vscode.workspace.getConfiguration('bunTidy', document);
  const candidates = TOOLS.filter(
    ({ setting, languages }) => languages.includes(document.languageId) && settings.get(setting, true),
  );
  const projects = await Promise.all(candidates.map(({ tool }) => findDocumentProject(document, tool)));

  return candidates.filter((_, index) => projects[index]).map(({ tool }) => tool);
}
