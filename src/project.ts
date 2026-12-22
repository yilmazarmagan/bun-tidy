import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

export type BunTool = 'fmt' | 'lint';

export const CONFIG_FILE = 'bunfig.toml';

/** True when bunfig.toml configures the tool. Without a section, the project uses another linter or formatter. */
export function hasToolSection(toml: string, tool: BunTool): boolean {
  const firstTable = toml.search(/^\s*\[/m);
  const topLevelKeys = firstTable === -1 ? toml : toml.slice(0, firstTable);

  return (
    new RegExp(`^\\s*\\[{1,2}\\s*${tool}\\s*[.\\]]`, 'm').test(toml) ||
    new RegExp(`^\\s*${tool}\\s*[.=]`, 'm').test(topLevelKeys)
  );
}

export async function isToolConfigured(directory: string, tool: BunTool): Promise<boolean> {
  try {
    return hasToolSection(await readFile(join(directory, CONFIG_FILE), 'utf8'), tool);
  } catch {
    return false;
  }
}

/** The nearest directory, up to the workspace folder, whose bunfig.toml configures the tool. */
export async function findProjectRoot(
  filePath: string,
  workspaceRoot: string,
  tool: BunTool,
): Promise<string | undefined> {
  let directory = dirname(filePath);

  while (isInside(workspaceRoot, directory)) {
    if (await isToolConfigured(directory, tool)) {
      return directory;
    }

    const parent = dirname(directory);

    if (parent === directory) {
      return undefined;
    }

    directory = parent;
  }

  return undefined;
}

function isInside(root: string, directory: string): boolean {
  const path = relative(root, directory);

  // On Windows, the path between two drives is absolute.
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}
