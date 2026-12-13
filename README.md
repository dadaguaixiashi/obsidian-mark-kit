# Mark Kit

[English] · [中文](README.zh-CN.md)

An Obsidian plugin for **semantic text emphasis**. Apply color, highlight, decoration, typography and animation styles to selected text — and let AI understand what each style means in your notes.

![Mark Kit styles preview](docs/preview.png)

## Why Mark Kit?

Most text-styling plugins make text _look_ different. Mark Kit also makes styles _mean_ something.

When you apply a style, the note's frontmatter gains a reference to a **vocabulary note** you maintain, where you define what each class means in your own workflow (`.red` = needs review, `.hl-green` = confirmed, and so on). Each note also gets a hidden, self-contained semantic block at the end, so an AI reading the note gets the meaning inline — no need to follow links or guess.

```markdown
---
emphasis-vocabulary: '[[Style vocabulary]]'
---

This [conclusion]{.hl-green} is confirmed, but [this one]{.red} needs review.

%% emphasis-styles
.red = needs review
.hl-green = confirmed
%%
```

The `%% ... %%` block is an Obsidian comment: invisible in reading view, fully readable by any AI that reads the raw Markdown.

## Features

- **31 styles in 7 groups** — text color, highlight, decoration, typography, rounded, gradient, animation (6 looping + 4 entrance).
- **Two ways to apply** — a grouped context menu (right-click selected text) and per-style commands in the command palette.
- **Vocabulary note** — you define what each style means; the plugin generates the template once and never overwrites your edits.
- **AI-readable semantic block** — auto-generated at the end of each note, lists only the classes actually used, keeps your manual overrides, and stays invisible in reading view.
- **Reading-view animations** — entrance animations play once per note; looping animations run continuously and respect `prefers-reduced-motion`.
- **Bilingual UI** — follows Obsidian's language (Chinese / English).

## Installation

### From the community plugin directory

1. Open **Settings → Community plugins**, browse, and search for **Mark Kit**.
2. Install and enable it.

### Manual installation

Copy `main.js`, `manifest.json`, and `styles.css` from the [latest release](../../releases/latest) into `<your vault>/.obsidian/plugins/mark-kit/`, then enable the plugin in Obsidian.

## Usage

1. Select some text in a note (select the whole marked span when removing a style).
2. Right-click → **Text styles** → pick a style; or open the command palette (`Ctrl/Cmd + P`) and search `Style:`.
3. On first use, set the **vocabulary note path** in the plugin settings and run **Create vocabulary template**. Fill in the "Meaning" column with your own conventions.
4. Styles are stored as `[text]{.class}` inline. You can type them by hand, and combine classes: `[text]{.red .shake}`.

### Commands

| Command                                         | Action                                                        |
| ----------------------------------------------- | ------------------------------------------------------------- |
| `Style: <name>`                                 | Apply a style to the selection (31 commands)                  |
| `Style: Remove emphasis`                        | Remove the style from the marked span                         |
| `Create vocabulary template`                    | Generate the vocabulary note at the configured path           |
| `Style: Refresh note semantics from vocabulary` | Rebuild the current note's semantic block from the vocabulary |

## Styles

| Group                | Classes                                                              |
| -------------------- | -------------------------------------------------------------------- |
| Text color           | `red` `orange` `green` `blue` `purple` `pink`                        |
| Highlight            | `hl-yellow` `hl-green` `hl-pink` `hl-blue` `hl-orange`               |
| Decoration           | `underline` `double-strike` `half-strike` `wavy-underline` `outline` |
| Typography           | `superscript` `subscript` `small-caps`                               |
| Rounded              | `rounded`                                                            |
| Gradient             | `gradient`                                                           |
| Animation · loop     | `shake` `wave` `blink` `glow` `glitch` `shimmer`                     |
| Animation · entrance | `pop` `rise` `flip` `typewriter`                                     |

Applying a new style from the same group replaces the old one (e.g. `red` → `blue`). Styles from different groups stack. Classes can also be combined manually in the Markdown source; when a gradient class is combined with a split-animation class, the gradient takes priority and the animation degrades to whole-span motion.

## Development

```bash
npm install
npm run build        # type-check + production bundle
npm run lint
npm run dev:test     # watch build, sync to .dev-vault for manual testing
```

## License

[0BSD](LICENSE)
