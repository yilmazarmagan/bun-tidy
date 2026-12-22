/**
 * Runs suite.ts in a real VS Code with a temporary profile and workspace. No window opens.
 * Set VSCODE_EXECUTABLE to use a VS Code that is already on the disk.
 * Set EXTENSION_PATH to test an unpacked .vsix file.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';

const TIMEOUT_MS = 180_000;
const EXTENSION_PATH = process.env['EXTENSION_PATH'] ?? resolve(import.meta.dir, '../..');

const TOOL_SECTIONS = `[lint]
ignorePatterns = ["generated"]

[lint.rules]
curly = ["error", "all"]
eqeqeq = "error"

[fmt]
singleQuote = true
ignorePatterns = ["generated"]
`;

const UNFORMATTED = 'export const name   = "x"\n';

const FILES = {
  'profile/User/settings.json': JSON.stringify({
    'editor.defaultFormatter': 'yilmazarmagan.bun-tidy',
    'editor.formatOnSave': true,
    'files.eol': '\n',
    '[plaintext]': { 'files.trimTrailingWhitespace': true },
    'security.workspace.trust.enabled': false,
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'workbench.startupEditor': 'none',
  }),
  'workspace/control.txt': 'text\n',
  'workspace/app/bunfig.toml': TOOL_SECTIONS,
  'workspace/app/format.ts': UNFORMATTED,
  'workspace/app/crlf.ts': 'export const a = 1;\r\nexport const b = 2;\r\n',
  'workspace/app/style.scss': '.a{.b{color:red}}\n',
  'workspace/app/syntax-error.ts': 'let = = 1;\n',
  'workspace/app/lint.ts': 'export const isOne = (a: number) => a == 1;\n',
  'workspace/app/type.ts': 'export const a = 1;\n',
  'workspace/app/quick-fix.ts': 'export function run(a: boolean) {\n  if (a) return "😀";\n  return "b";\n}\n',
  'workspace/app/fix-all.ts':
    'export function run(a: boolean) {\n  if (a) return 1;\n  if (!a) return 2;\n  return 3;\n}\n',
  'workspace/app/fix-on-save.ts': 'export function run(a: boolean) {\n  if (a) return "x"\n  return "y"\n}\n',
  'workspace/app/generated/file.ts': `${UNFORMATTED}debugger;\n`,
  'workspace/plain/bunfig.toml': '[install]\nexact = true\n',
  'workspace/plain/file.ts': `${UNFORMATTED}debugger;\n`,
  'workspace/broken/bunfig.toml': `${TOOL_SECTIONS}semi = \n`,
  'workspace/broken/file.ts': `${UNFORMATTED}debugger;\n`,
};

const directory = await mkdtemp(join(tmpdir(), 'bun-tidy-e2e-'));

try {
  for (const [path, content] of Object.entries(FILES)) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), content);
  }

  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, 'suite.ts')],
    outdir: directory,
    naming: 'suite.cjs',
    target: 'node',
    format: 'cjs',
    external: ['vscode'],
  });

  if (!build.success) {
    throw new AggregateError(build.logs, 'The build of the suite failed.');
  }

  process.exitCode = await runVSCode(process.env['VSCODE_EXECUTABLE'] ?? (await downloadAndUnzipVSCode('stable')));
} finally {
  await rm(directory, { recursive: true, force: true, maxRetries: 5 });
}

function runVSCode(executable: string): Promise<number> {
  // Variables of a VS Code terminal connect the new process to the open VS Code. A display lets it open a window.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(VSCODE_|ELECTRON_|DISPLAY$|WAYLAND_DISPLAY$)/.test(name)),
  );

  return new Promise((done, reject) => {
    const child = spawn(
      executable,
      [
        join(directory, 'workspace'),
        '--ozone-platform=headless',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-workspace-trust',
        '--skip-welcome',
        '--skip-release-notes',
        `--user-data-dir=${join(directory, 'profile')}`,
        `--extensions-dir=${join(directory, 'extensions')}`,
        `--extensionDevelopmentPath=${EXTENSION_PATH}`,
        `--extensionTestsPath=${join(directory, 'suite.cjs')}`,
      ],
      { env: { ...env, BUN_TIDY_LOGS: join(directory, 'profile', 'logs') }, stdio: 'inherit', timeout: TIMEOUT_MS },
    );

    child.on('error', reject);
    child.on('close', (exitCode) => done(exitCode ?? 1));
  });
}
