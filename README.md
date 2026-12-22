# Bun Tidy

Lint and format in VS Code with the `bun lint` and `bun fmt` commands of your project.

> **Unofficial.** Bun Tidy is a community extension. It is not made, endorsed or supported by the Bun team.

## Features

- **Format:** on save or with **Format Document**. Works for TypeScript, JavaScript, JSON, CSS, SCSS, Less, HTML, Markdown, YAML, TOML, GraphQL, Vue and Svelte.
- **Lint:** problems in TypeScript and JavaScript files while you type.
- **Quick fixes:** fix one problem from the light bulb, or all problems in the file at once.
- **Your configuration:** Bun Tidy runs the Bun on your computer with the `bunfig.toml` of the project. It has no rules of its own, and it obeys `ignorePatterns`.

## Requirements

- Bun 1.5.0 or later. Bun Tidy looks in the `PATH` and then in `~/.bun/bin`.
- A `bunfig.toml` with a `[lint]` section, a `[fmt]` section, or both.

Each section turns on its own tool. A project without a section is left alone, so projects that use another linter or formatter can be in the same workspace.

```toml
[lint.rules]
eqeqeq = "error"

[fmt]
singleQuote = true
```

In a monorepo, Bun Tidy uses the nearest `bunfig.toml` that has the section.

## Format and fix on save

Add this to your VS Code settings:

```json
{
  "[typescript]": {
    "editor.defaultFormatter": "yilmazarmagan.bun-tidy",
    "editor.formatOnSave": true
  },
  "editor.codeActionsOnSave": {
    "source.fixAll.bunTidy": "explicit"
  }
}
```

If other projects use a different formatter, put `editor.defaultFormatter` in the `.vscode/settings.json` of each project.

## Status bar

**✓ Bun Tidy** shows that at least one tool is on for the active file. The tooltip lists the tools. Click the entry to show the output, which has the result and the time of each run.

## Settings

| Setting                 | Default  | Description                                                          |
| ----------------------- | -------- | -------------------------------------------------------------------- |
| `bunTidy.format.enable` | `true`   | Format files with `bun fmt`.                                         |
| `bunTidy.lint.enable`   | `true`   | Show `bun lint` problems.                                            |
| `bunTidy.lint.run`      | `onType` | `onType`: shortly after you stop typing. `onSave`: on open and save. |
| `bunTidy.bunPath`       | empty    | Path of the Bun executable.                                          |

## Commands

- **Bun Tidy: Fix All Lint Problems**
- **Bun Tidy: Show Output**

## Problems

- **Nothing happens:** make sure that `bunfig.toml` has the section. If you add the first `bunfig.toml` to an open workspace, run **Developer: Reload Window**.
- **Bun Tidy is red in the status bar:** click it to show the output. Usually `bunfig.toml` or the file has a syntax error.
- **Restricted Mode:** Bun Tidy does not run in an untrusted workspace, because `bunfig.toml` can load lint plugins, and plugins run code.

## Development

```sh
bun install
bun run check      # lint, format check, types and unit tests
bun run test:e2e   # tests in a real VS Code, without a window
bun run package    # bun-tidy.vsix
```

## License

[MIT](LICENSE)
