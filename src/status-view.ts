import type { BunTool } from './project';

export interface StatusView {
  text: string;
  tooltip: string;
  isFailed: boolean;
}

/** The status bar entry for the active file, or undefined when no tool applies to it. */
export function getStatusView(tools: BunTool[], failures: ReadonlyMap<BunTool, string>): StatusView | undefined {
  if (tools.length === 0) {
    return undefined;
  }

  const lines = tools.map((tool) => `bun ${tool}: ${failures.get(tool) ?? 'on'}`);
  const isFailed = tools.some((tool) => failures.has(tool));

  return {
    text: `${isFailed ? '$(error)' : '$(check)'} Bun Tidy`,
    tooltip: [...lines, '', 'Click to show the output'].join('\n'),
    isFailed,
  };
}
