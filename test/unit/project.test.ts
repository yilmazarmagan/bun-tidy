import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findProjectRoot, hasToolSection } from '../../src/project';

describe('hasToolSection', () => {
  test.each([
    ['[fmt]'],
    ['[install]\nexact = true\n\n[fmt]\nsingleQuote = true'],
    ['  [ fmt ]'],
    ['[fmt.overrides]'],
    ['[[fmt.overrides]]'],
    ['fmt = { singleQuote = true }'],
    ['fmt.singleQuote = true\n[install]'],
    ['[install]\r\nexact = true\r\n[fmt]\r\n'],
  ])('finds the section in %j', (toml) => {
    expect(hasToolSection(toml, 'fmt')).toBe(true);
  });

  test.each([
    [''],
    ['[lint]'],
    ['# [fmt]'],
    ['[fmtx]'],
    ['[install.fmt]'],
    ['[run]\nfmt = "other"'],
    ['title = "[fmt]"'],
  ])('finds no section in %j', (toml) => {
    expect(hasToolSection(toml, 'fmt')).toBe(false);
  });
});

describe('findProjectRoot', () => {
  let workspace = '';

  beforeAll(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'bun-tidy-'));
    const files = {
      'bunfig.toml': '[lint]',
      'root/bunfig.toml': '[fmt]\n[lint]',
      'root/packages/a/bunfig.toml': '[install]\nexact = true',
      'root/packages/b/bunfig.toml': '[fmt]',
      'root/..hidden/a.ts': '',
      'plain/a.ts': '',
    };

    for (const [path, content] of Object.entries(files)) {
      await mkdir(join(workspace, path, '..'), { recursive: true });
      await writeFile(join(workspace, path), content);
    }
  });

  afterAll(() => rm(workspace, { recursive: true }));

  const find = (file: string, tool: 'fmt' | 'lint', root = 'root') =>
    findProjectRoot(join(workspace, file), join(workspace, root), tool);

  test('uses the nearest bunfig.toml that has the section', async () => {
    expect(await find('root/packages/b/src/x.ts', 'fmt')).toBe(join(workspace, 'root/packages/b'));
    expect(await find('root/packages/b/src/x.ts', 'lint')).toBe(join(workspace, 'root'));
    expect(await find('root/packages/a/x.ts', 'fmt')).toBe(join(workspace, 'root'));
  });

  test('does not look above the workspace folder', async () => {
    expect(await find('plain/a.ts', 'lint', 'plain')).toBeUndefined();
  });

  test('accepts a directory name that starts with two dots', async () => {
    expect(await find('root/..hidden/a.ts', 'fmt')).toBe(join(workspace, 'root'));
  });
});
