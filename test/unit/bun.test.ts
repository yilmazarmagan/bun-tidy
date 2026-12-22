import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { BunNotFoundError, resolveBunPath, runBun } from '../../src/bun';

const EXECUTABLE = process.platform === 'win32' ? 'bun.exe' : 'bun';
let directory = '';

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'bun-tidy-'));
  await mkdir(join(directory, 'bin'));
  await writeFile(join(directory, 'bin', EXECUTABLE), '');
  await chmod(join(directory, 'bin', EXECUTABLE), 0o755);
});

afterAll(() => rm(directory, { recursive: true }));

describe('resolveBunPath', () => {
  test('uses the configured path and expands the home directory', () => {
    expect(resolveBunPath('/opt/bun')).toBe('/opt/bun');
    expect(resolveBunPath('~/tools/bun')).toBe(`${homedir()}/tools/bun`);
  });

  test('uses the first match in the search path', () => {
    const searchPath = [join(directory, 'missing'), join(directory, 'bin')].join(delimiter);

    expect(resolveBunPath('', searchPath)).toBe(join(directory, 'bin', EXECUTABLE));
  });
});

describe('runBun', () => {
  const run = (code: string, input = '', signal?: AbortSignal) =>
    runBun({ bunPath: process.execPath, args: ['-e', code], cwd: directory, input, signal });

  test('sends the input and returns the output and the exit code', async () => {
    const input = 'ğ😀'.repeat(50_000);
    const result = await run('process.stdout.write(await Bun.stdin.text()); process.exitCode = 1', input);

    expect(result).toEqual({ exitCode: 1, stdout: input, stderr: '' });
  });

  test('accepts a process that exits before it reads the input', async () => {
    expect((await run('process.exit(2)', 'x'.repeat(5_000_000))).exitCode).toBe(2);
  });

  test('rejects when the run is cancelled', async () => {
    const controller = new AbortController();
    const result = run('await Bun.sleep(10_000)', '', controller.signal);
    controller.abort();

    await expect(result).rejects.toThrow('abort');
  });

  test('reports a missing executable', async () => {
    const result = runBun({ bunPath: join(directory, 'missing'), args: [], cwd: directory, input: '' });

    await expect(result).rejects.toBeInstanceOf(BunNotFoundError);
  });
});
