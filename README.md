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

- **31 built-in styles in 7 groups** — text color, highlight, decoration, typography, rounded, gradient, animation (6 looping + 4 entrance).
- **Two ways to apply** — a grouped context menu (right-click selected text) and per-style commands in the command palette.
- **Custom styles** — add, edit or delete your own styles in the plugin settings (class name, display label, CSS declarations). No CSS file required; they appear in the right-click **Custom** group.
- **AI auto-annotation (optional)** — select text and let an OpenAI-compatible model suggest annotations based on your vocabulary meanings. Off by default; while off, no AI action appears anywhere.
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
2. Right-click → **Text styles** → pick a style; or open the command palette (`Ctrl/Cmd + P`) and search `Style:`. To display icons and live style previews in the menu, the plugin renders the editor context menu as an Obsidian DOM menu (on macOS this overrides the **Appearance → Native menus** setting for editor right-clicks).
3. On first use, set the **vocabulary note path** in the plugin settings and run **Create vocabulary template**. Fill in the "Meaning" column with your own conventions.
4. Styles are stored as `[text]{.class}` inline. You can type them by hand, and combine classes: `[text]{.red .shake}`.

### Semantics: vocabulary is the only source

The plugin ships **no built-in meanings** for its styles. The "Meaning" column in your vocabulary note is the single source of semantics:

- Only rows whose "Meaning" cell is non-empty are written into a note's semantic block.
- Only classes with a non-empty meaning are offered to **AI auto-annotation**.
- Leaving a row blank simply excludes that style from AI; it still works visually when applied manually.

### AI auto-annotation

1. Open **Settings → Mark Kit → AI annotation** and turn on **Enable AI annotation**.
2. Fill in the fields that appear:
   - **Base URL** — an OpenAI-compatible endpoint, e.g. `https://api.deepseek.com/v1` or `http://localhost:11434/v1` (Ollama). A URL already ending in `/chat/completions` is used as-is.
   - **API key** — optional; sent as `Authorization: Bearer …`. Leave empty for local unauthenticated services such as Ollama. It is stored in plain text in the plugin's `data.json`.
   - **Model** — the `model` field, e.g. `deepseek-chat` or `llama3.1`.
3. Back in a note, select the text you want annotated and right-click → **Text styles** → **AI annotate selection** (also available as the `AI annotate selection` command).
4. The plugin sends the selected text (split into paragraphs of up to ~2000 characters), your note tags and the non-empty vocabulary meanings to the endpoint. Every suggestion is validated locally before writing: known classes only, at most one class per style group, quotes must exist verbatim in the selection, and nothing may fall inside frontmatter, code, comments, links or existing marks.
5. All valid suggestions are written in a single transaction, together with the semantic block update — one `Ctrl/Cmd + Z` undoes everything.

Notes:

- Only the OpenAI-compatible `POST {Base URL}/chat/completions` format is supported.
- If the vocabulary has no non-empty meanings, nothing is sent and a notice explains why.
- If any batch fails (network error, timeout, unparseable JSON after one retry), nothing is written.
- If the note changes while the request is in flight, the write is cancelled rather than risking misplaced marks.
- Turning the switch off removes the menu item and the command immediately.

### Custom styles

1. Open **Settings → Mark Kit → Custom styles** and click **Add custom style**.
2. Fill in:
   - **Class name** — lowercase letters, digits and hyphens, starting with a letter (e.g. `callout-warn`); it must not match a built-in style.
   - **Display name** — the label shown in the menu.
   - **CSS declarations** — declarations only, e.g. `background: #fff3bf; border-radius: 4px;`. The plugin wraps them as `.callout-warn { … }`; selectors and `{ }` braces are not allowed.
3. A live preview is shown in the dialog. Save to add it to the right-click **Text styles → Custom** group; you can reorder, edit or delete it later from the same list.
4. Custom styles are stored in the plugin settings (not a CSS file), are applied as `[text]{.callout-warn}`, do not enter the command palette, and do not replace built-in styles in the same group.
5. To let AI auto-annotation use a custom style, click **Sync to vocabulary note** in settings to append any missing custom-style rows (existing meanings and rows are preserved), then fill in the Meaning column.

### Commands

| Command                                          | Action                                                        |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `Style: <name>`                                  | Apply a built-in style to the selection (31 commands)         |
| `Style: Remove emphasis`                         | Remove the style from the marked span                         |
| `AI annotate selection`                          | AI-annotate the selection (only when enabled and configured)  |
| `Create vocabulary template`                     | Generate the vocabulary note at the configured path           |
| `Style: Refresh note semantics from vocabulary`  | Rebuild the current note's semantic block from the vocabulary |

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

Applying a new style from the same group replaces the old one (e.g. `red` → `blue`). Styles from different groups stack. Custom styles are appended as-is and do not remove built-in classes. Classes can also be combined manually in the Markdown source; when a gradient class is combined with a split-animation class, the gradient takes priority and the animation degrades to whole-span motion.

## Development

```bash
npm install
npm run build        # type-check + production bundle
npm test             # run unit tests (AI validation gates, custom styles, editing ops)
npm run lint
npm run dev:test     # watch build, sync to .dev-vault for manual testing
```

## License

[0BSD](LICENSE)
