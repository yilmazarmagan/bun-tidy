export interface LineEdit {
  startLine: number;
  endLine: number;
  endCharacter: number;
  text: string;
}

/** The smallest block of lines that changes source into output, so that cursors and folds outside it stay. */
export function getLineEdit(source: string, output: string, eol: string): LineEdit | undefined {
  const sourceLines = source.split(/\r?\n/);
  const outputLines = output.split(/\r?\n/);
  const shortest = Math.min(sourceLines.length, outputLines.length);

  if (sourceLines.length === outputLines.length && sourceLines.every((line, index) => line === outputLines[index])) {
    return undefined;
  }

  let prefix = 0;

  while (prefix < shortest - 1 && sourceLines[prefix] === outputLines[prefix]) {
    prefix += 1;
  }

  let suffix = 0;

  while (suffix < shortest - prefix && sourceLines.at(-1 - suffix) === outputLines.at(-1 - suffix)) {
    suffix += 1;
  }

  const text = outputLines.slice(prefix, outputLines.length - suffix).join(eol);
  const hasSuffix = suffix > 0;
  const isRemoval = outputLines.length - suffix === prefix;

  return {
    startLine: prefix,
    endLine: hasSuffix ? sourceLines.length - suffix : sourceLines.length - 1,
    endCharacter: hasSuffix ? 0 : (sourceLines.at(-1)?.length ?? 0),
    text: hasSuffix && !isRemoval ? text + eol : text,
  };
}

/** The line ending that output needs, when it is not the current one. Undefined when output has one line. */
export function getChangedEol(output: string, eol: string): string | undefined {
  const outputEol = output.match(/\r?\n/)?.[0];

  return outputEol === eol ? undefined : outputEol;
}
