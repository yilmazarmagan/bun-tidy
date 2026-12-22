import * as vscode from 'vscode';
import { type BunTool, findProjectRoot } from './project';

/** The directory where the tool runs for this document. Undefined when no project turns the tool on. */
export async function findDocumentProject(document: vscode.TextDocument, tool: BunTool): Promise<string | undefined> {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);

  return folder && findProjectRoot(document.fileName, folder.uri.fsPath, tool);
}
