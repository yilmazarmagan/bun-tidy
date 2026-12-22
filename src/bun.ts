import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

const TIMEOUT_MS = 20_000;

export class BunNotFoundError extends Error {
  constructor() {
    super('The Bun executable was not found. Install Bun or set "bunTidy.bunPath".');
  }
}

interface RunBunOptions {
  bunPath: string;
  args: string[];
  cwd: string;
  input: string;
  signal?: AbortSignal;
}

export interface BunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export function resolveBunPath(configuredPath: string, searchPath = process.env['PATH'] ?? ''): string {
  if (configuredPath) {
    return configuredPath.replace(/^~(?=[/\\])/, homedir());
  }

  const executable = process.platform === 'win32' ? 'bun.exe' : 'bun';
  const directories = [...searchPath.split(delimiter).filter(Boolean), join(homedir(), '.bun', 'bin')];
  const bunPath = directories.map((directory) => join(directory, executable)).find((path) => existsSync(path));

  if (!bunPath) {
    throw new BunNotFoundError();
  }

  return bunPath;
}

export function runBun({ bunPath, args, cwd, input, signal }: RunBunOptions): Promise<BunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bunPath, args, {
      cwd,
      signal,
      timeout: TIMEOUT_MS,
      windowsHide: true,
      env: { ...process.env, NO_COLOR: '1' },
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (error: NodeJS.ErrnoException) =>
      reject(error.code === 'ENOENT' ? new BunNotFoundError() : error),
    );
    child.on('close', (exitCode) =>
      resolve({ exitCode, stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString() }),
    );
    // Bun can exit before it reads all input. The exit code reports that problem.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}
