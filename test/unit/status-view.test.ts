import { describe, expect, test } from 'bun:test';
import { getStatusView } from '../../src/status-view';

describe('getStatusView', () => {
  test('is hidden when no tool applies to the file', () => {
    expect(getStatusView([], new Map([['fmt', 'error: x']]))).toBeUndefined();
  });

  test('shows the tools that are on', () => {
    expect(getStatusView(['lint', 'fmt'], new Map())).toEqual({
      text: '$(check) Bun Tidy',
      tooltip: 'bun lint: on\nbun fmt: on\n\nClick to show the output',
      isFailed: false,
    });
  });

  test('shows a failure only for a tool of the file', () => {
    const failures = new Map([['lint', 'error: broken'] as const]);

    expect(getStatusView(['lint', 'fmt'], failures)).toMatchObject({ text: '$(error) Bun Tidy', isFailed: true });
    expect(getStatusView(['fmt'], failures)).toMatchObject({ text: '$(check) Bun Tidy', isFailed: false });
  });
});
