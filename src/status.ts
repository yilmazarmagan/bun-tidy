import * as vscode from 'vscode';
import { FORMAT_LANGUAGES } from './languages';
import type { BunTool } from './project';

/** The output channel and the entry in the language status menu ({} in the status bar). */
export class Status implements vscode.Disposable {
  private readonly output = vscode.window.createOutputChannel('Bun Tidy', { log: true });
  private readonly item = vscode.languages.createLanguageStatusItem('bunTidy.status', FORMAT_LANGUAGES);
  private readonly failures = new Map<BunTool, string>();
  private isMissingBunShown = false;

  constructor() {
    this.item.name = 'Bun Tidy';
    this.item.command = { command: 'bunTidy.showOutput', title: 'Show output' };
    this.update();
  }

  reportSuccess(tool: BunTool) {
    this.failures.delete(tool);
    this.update();
  }

  reportFailure(tool: BunTool, document: vscode.TextDocument, details: string) {
    this.output.error(`bun ${tool} failed for ${document.fileName}\n${details}`);
    this.failures.set(tool, details.match(/^error: .*$/m)?.[0] ?? `bun ${tool} failed`);
    this.update();
  }

  reportMissingBun(tool: BunTool, message: string) {
    this.output.error(message);
    this.failures.set(tool, message);
    this.update();

    if (!this.isMissingBunShown) {
      this.isMissingBunShown = true;
      void this.showMissingBun(message);
    }
  }

  show() {
    this.output.show();
  }

  dispose() {
    this.item.dispose();
    this.output.dispose();
  }

  private async showMissingBun(message: string) {
    const openSettings = 'Open Settings';
    const answer = await vscode.window.showErrorMessage(`Bun Tidy: ${message}`, openSettings);

    if (answer === openSettings) {
      await vscode.commands.executeCommand('workbench.action.openSettings', 'bunTidy.bunPath');
    }
  }

  private update() {
    const [failure] = this.failures.values();
    this.item.text = failure ? 'Bun Tidy: failed' : 'Bun Tidy';
    this.item.detail = failure;
    this.item.severity = failure ? vscode.LanguageStatusSeverity.Error : vscode.LanguageStatusSeverity.Information;
  }
}
