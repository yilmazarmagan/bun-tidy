import * as vscode from 'vscode';
import { getChangedEol, getLineEdit } from './line-edit';

export function getTextEdits(document: vscode.TextDocument, output: string): vscode.TextEdit[] {
  const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const edit = getLineEdit(document.getText(), output, eol);

  return edit
    ? [vscode.TextEdit.replace(new vscode.Range(edit.startLine, 0, edit.endLine, edit.endCharacter), edit.text)]
    : [];
}

/** The edits of a formatter, which can also change the line endings of the file. */
export function getFormatEdits(document: vscode.TextDocument, output: string): vscode.TextEdit[] {
  const eol = getChangedEol(output, document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
  const edits = getTextEdits(document, output);

  return eol
    ? [...edits, vscode.TextEdit.setEndOfLine(eol === '\r\n' ? vscode.EndOfLine.CRLF : vscode.EndOfLine.LF)]
    : edits;
}

export function toAbortSignal(token: vscode.CancellationToken): AbortSignal {
  const controller = new AbortController();

  if (token.isCancellationRequested) {
    controller.abort();
  } else {
    token.onCancellationRequested(() => controller.abort());
  }

  return controller.signal;
}
