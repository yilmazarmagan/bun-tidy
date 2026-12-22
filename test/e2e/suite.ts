import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';

const START_MS = 30_000;
const WAIT_MS = 8_000;
/** Longer than the typing pause and one lint run. */
const QUIET_MS = 2_000;

const UNFORMATTED = 'export const name   = "x"\n';
const FORMATTED = "export const name = 'x';\n";

const getPath = (path: string) => join(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '', path);
const read = (path: string) => readFile(getPath(path), 'utf8');
const sleep = (duration: number) => new Promise((resolve) => setTimeout(resolve, duration));

async function open(path: string) {
  const document = await vscode.workspace.openTextDocument(getPath(path));
  const editor = await vscode.window.showTextDocument(document);

  return { document, editor };
}

/** Makes the document dirty and saves it, so that the save actions run. */
async function save(path: string) {
  const { document, editor } = await open(path);
  await editor.edit((edit) => edit.insert(document.lineAt(document.lineCount - 1).range.end, '\n'));
  // VS Code cancels a save when another extension registers its code actions at the same time.
  await waitFor(`Expected a save of ${path}`, () => document.save(), Boolean);

  return document;
}

const getRules = (document: vscode.TextDocument) =>
  vscode.languages
    .getDiagnostics(document.uri)
    .filter(({ source }) => source === 'bun lint')
    .map(({ code }) => (typeof code === 'string' ? code : ''))
    .toSorted((a, b) => a.localeCompare(b));

async function waitFor<T>(
  description: string,
  getValue: () => T | Thenable<T>,
  isDone: (value: T) => boolean,
  timeout = WAIT_MS,
) {
  const end = Date.now() + timeout;
  let value = await getValue();

  while (!isDone(value)) {
    assert.ok(Date.now() < end, `${description}. Last value: ${JSON.stringify(value)}`);
    await sleep(50);
    value = await getValue();
  }

  return value;
}

const waitForRules = (document: vscode.TextDocument, ...rules: string[]) =>
  waitFor(
    `Expected the rules ${JSON.stringify(rules)}`,
    () => getRules(document),
    (value) => JSON.stringify(value) === JSON.stringify(rules),
  );

/** VS Code runs no save action in its first seconds. Its own trim action shows when they start. */
const waitForSaveActions = () =>
  waitFor(
    'Expected VS Code to run its save actions',
    async () => {
      const { document, editor } = await open('control.txt');
      await editor.edit((edit) => edit.insert(document.lineAt(0).range.end, '  '));
      await document.save();

      return read('control.txt');
    },
    (text) => text === 'text\n',
    START_MS,
  );

async function readLog() {
  const logs = process.env['BUN_TIDY_LOGS'] ?? '';
  const files = await readdir(logs, { recursive: true });
  const texts = await Promise.all(
    files.filter((file) => file.endsWith('Bun Tidy.log')).map((file) => readFile(join(logs, file), 'utf8')),
  );

  return texts.join('\n');
}

/**
 * Asks again until the quick fix is there. VS Code cancels a request, or skips a provider, when another extension
 * registers its code actions at the same time.
 */
const waitForQuickFix = (document: vscode.TextDocument, line: number, title: string) =>
  waitFor(
    `Expected the quick fix "${title}"`,
    async () => {
      try {
        const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
          'vscode.executeCodeActionProvider',
          document.uri,
          document.lineAt(line).range,
          vscode.CodeActionKind.QuickFix.value,
        );

        return actions.find((action) => action.title === title);
      } catch (error) {
        if (error instanceof Error && error.name === 'Canceled') {
          return undefined;
        }

        throw error;
      }
    },
    Boolean,
  );

const TESTS: Record<string, () => Promise<void>> = {
  'activates in a workspace with bunfig.toml': async () => {
    const extension = vscode.extensions.getExtension('yilmazarmagan.bun-tidy');
    await waitFor('Expected an active extension', () => extension?.isActive, Boolean);
    await waitForSaveActions();
  },
  'formats on save': async () => {
    await save('app/format.ts');
    assert.equal(await read('app/format.ts'), FORMATTED);
    await waitFor('Expected the run in the log', readLog, (text) =>
      /bun fmt .*format\.ts: formatted \(\d+ ms\)/.test(text),
    );
  },
  'formats SCSS on save': async () => {
    await save('app/style.scss');
    assert.equal(await read('app/style.scss'), '.a {\n  .b {\n    color: red;\n  }\n}\n');
  },
  'changes CRLF to the line ending of bun fmt': async () => {
    await save('app/crlf.ts');
    assert.equal(await read('app/crlf.ts'), 'export const a = 1;\nexport const b = 2;\n');
  },
  'keeps a file with a syntax error': async () => {
    await save('app/syntax-error.ts');
    assert.equal(await read('app/syntax-error.ts'), 'let = = 1;\n\n');
  },
  'shows problems on open': async () => {
    const { document } = await open('app/lint.ts');
    await waitForRules(document, 'eqeqeq');
    const [diagnostic] = vscode.languages.getDiagnostics(document.uri).filter(({ source }) => source === 'bun lint');
    assert.equal(diagnostic && document.getText(diagnostic.range), '==');
    assert.equal(diagnostic?.severity, vscode.DiagnosticSeverity.Error);
  },
  'shows and clears problems while the user types': async () => {
    const { document, editor } = await open('app/type.ts');
    const end = document.lineAt(document.lineCount - 1).range.end;
    await editor.edit((edit) => edit.insert(end, 'debugger;\n'));
    await waitForRules(document, 'no-debugger');
    await editor.edit((edit) => edit.delete(document.lineAt(1).rangeIncludingLineBreak));
    await waitForRules(document);
    await document.save();
  },
  'applies a quick fix': async () => {
    const { document } = await open('app/quick-fix.ts');
    await waitForRules(document, 'curly');
    const fix = await waitForQuickFix(document, 1, 'Fix this curly problem');
    assert.ok(fix?.edit);
    assert.equal(fix.isPreferred, true);
    await vscode.workspace.applyEdit(fix.edit);
    assert.equal(document.lineAt(1).text, '  if (a) {return "😀";}');
    await waitForRules(document);
    await document.save();
  },
  'fixes all problems with the command': async () => {
    const { document } = await open('app/fix-all.ts');
    await waitForRules(document, 'curly', 'curly');
    await vscode.commands.executeCommand('bunTidy.fixAll');
    assert.match(document.getText(), /if \(a\) \{return 1;\}\n {2}if \(!a\) \{return 2;\}/);
    await waitForRules(document);
    await document.save();
  },
  'fixes all problems and then formats on save': async () => {
    const editorSettings = vscode.workspace.getConfiguration('editor');
    const setting = { 'source.fixAll.bunTidy': 'explicit' };
    await editorSettings.update('codeActionsOnSave', setting, vscode.ConfigurationTarget.Global);
    await save('app/fix-on-save.ts');
    await editorSettings.update('codeActionsOnSave', undefined, vscode.ConfigurationTarget.Global);
    assert.equal(
      await read('app/fix-on-save.ts'),
      "export function run(a: boolean) {\n  if (a) {\n    return 'x';\n  }\n  return 'y';\n}\n",
    );
  },
  'leaves an ignored file alone': async () => {
    const document = await save('app/generated/file.ts');
    await sleep(QUIET_MS);
    assert.equal(await read('app/generated/file.ts'), `${UNFORMATTED}debugger;\n\n`);
    assert.deepEqual(getRules(document), []);
  },
  'leaves a project without the sections alone, until they are added': async () => {
    const document = await save('plain/file.ts');
    await sleep(QUIET_MS);
    assert.equal(await read('plain/file.ts'), `${UNFORMATTED}debugger;\n\n`);
    assert.deepEqual(getRules(document), []);

    await writeFile(getPath('plain/bunfig.toml'), '[lint]\n\n[fmt]\nsingleQuote = true\n');
    await waitForRules(document, 'no-debugger');
    await save('plain/file.ts');
    assert.equal(await read('plain/file.ts'), `${FORMATTED}debugger;\n`);
  },
  'reports a broken bunfig.toml and continues after the repair': async () => {
    const document = await save('broken/file.ts');
    const log = await waitFor(
      'Expected both failures in the log',
      readLog,
      (text) => /bun lint failed for .*broken/.test(text) && /bun fmt failed for .*broken/.test(text),
    );
    assert.match(log, /bunfig\.toml/);
    assert.equal(await read('broken/file.ts'), `${UNFORMATTED}debugger;\n\n`);
    assert.deepEqual(getRules(document), []);

    await writeFile(getPath('broken/bunfig.toml'), '[lint]\n\n[fmt]\nsingleQuote = true\n');
    await waitForRules(document, 'no-debugger');
    await save('broken/file.ts');
    assert.equal(await read('broken/file.ts'), `${FORMATTED}debugger;\n`);
  },
};

/** VS Code calls this function. A rejection gives a non-zero exit code. */
export async function run() {
  const failures: string[] = [];

  for (const [name, test] of Object.entries(TESTS)) {
    try {
      await test();
      console.log(`pass  ${name}`);
    } catch (error) {
      failures.push(name);
      console.log(`FAIL  ${name}\n${String(error)}`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`${failures.length} of ${Object.keys(TESTS).length} end-to-end tests failed.`);
  }

  console.log(`${Object.keys(TESTS).length} end-to-end tests passed.`);
}
