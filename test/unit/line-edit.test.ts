import { describe, expect, test } from 'bun:test';
import { getChangedEol, getLineEdit } from '../../src/line-edit';

function applyEdit(source: string, output: string, eol = '\n') {
  const edit = getLineEdit(source, output, eol);

  if (!edit) {
    return source;
  }

  const lines = source.split(eol);
  const offsetAt = (line: number, character: number) =>
    lines.slice(0, line).reduce((sum, text) => sum + text.length + eol.length, 0) + character;

  return (
    source.slice(0, offsetAt(edit.startLine, 0)) + edit.text + source.slice(offsetAt(edit.endLine, edit.endCharacter))
  );
}

describe('getLineEdit', () => {
  test('returns nothing when only the line endings are different', () => {
    expect(getLineEdit('a\r\nb\r\n', 'a\nb\n', '\r\n')).toBeUndefined();
  });

  test('changes only the lines that are different', () => {
    expect(getLineEdit('a\nb\nc\n', 'a\nB\nc\n', '\n')).toEqual({
      startLine: 1,
      endLine: 2,
      endCharacter: 0,
      text: 'B\n',
    });
  });

  test('uses the line ending of the document', () => {
    expect(applyEdit('a\r\nb\r\nc', 'a\nx\ny\nc', '\r\n')).toBe('a\r\nx\r\ny\r\nc');
  });

  test('gives the output for each pair of short texts', () => {
    const texts = [''];

    for (let index = 0; texts.length < 364; index += 1) {
      texts.push(...['a', 'b', '\n'].map((character) => texts[index] + character));
    }

    const failures = texts.flatMap((source) =>
      texts.filter((output) => applyEdit(source, output) !== output).map((output) => [source, output]),
    );

    expect(failures).toEqual([]);
  });
});

describe('getChangedEol', () => {
  test('returns the new line ending only when it changes', () => {
    expect(getChangedEol('a\nb\n', '\r\n')).toBe('\n');
    expect(getChangedEol('a\r\n', '\n')).toBe('\r\n');
    expect(getChangedEol('a\n', '\n')).toBeUndefined();
    expect(getChangedEol('a', '\r\n')).toBeUndefined();
  });
});
