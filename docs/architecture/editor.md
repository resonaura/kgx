<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# Editor

Editor is a document and code editor program of `@kgx/desktop`
(`packages/components/desktop/src/programs/editor`), for rich documents, code and Markdown. It is built strictly from KazumiGX primitives
and theme tokens so it renders identically over the Browser DOM and the KazumiGX WASM/Native engine.

## Parts

| Folder     | Responsibility                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------ |
| `model`    | Document state, runs, selections, editing, smart indentation, language detection, find, outline  |
| `formats`  | Pure TypeScript codecs for `.rtf`, `.docx`, `.doc` (OLE2), `.odt`, `.html`, `.md`, and `.txt`    |
| `markdown` | Source-mapped Markdown AST, surgical patching, ASCII/Mermaid diagrams, bidirectional scroll sync |
| `surface`  | Renderer-neutral rich and syntax-highlighted code surfaces with hanging-indent soft wrap         |
| `view`     | Unified glass header, multi-tab strip, formatting ribbons, resizable split preview, status bar   |

## Capabilities

- **Automatic language & format detection:** Detects programming languages and Markdown from file
  extensions, filenames (`Dockerfile`, `Makefile`, `Cargo.toml`, etc.), shebangs (`#!`), and
  content heuristics even for untitled or `.txt` files, leveraging `@kgx/ui`'s 250+ syntax grammars.
- **Theme-backed highlights & syntax:** Code token colors use `useSyntaxTheme()` (`@kgx/ui`), and
  rich-text highlight swatches, search hits, bracket matches, and selections resolve through KGX
  semantic theme tokens (`hueYellow`, `hueRose`, `hueOrange`, `hueGreen`, `hueBlue`, `hueAmber`,
  `accent`).
- **Smart indentation & hanging-indent soft wrap:** Automatically detects tabs vs spaces and indent
  width on open, preserves and increases indentation on `Enter`, expands `{|}`/`[|]`/`(|)` pairs,
  auto-dedents closing brackets, supports `Tab`/`Shift+Tab` multi-line indent and `⌘/` comments,
  and aligns wrapped continuation lines cleanly under each line's indentation column.
- **Rich documents:** Full read/write support for `.rtf` (including `\uN`/`\ucN` Unicode and
  CP1251/CP1252 escapes, tables, and hyperlinks), `.docx` (OOXML), `.odt` (ODF 1.2), `.html`, and
  `.md`; read support for legacy binary `.doc` (OLE2 CFBF + FIB + CLX Piece Table, UTF-16LE and
  CP1252, tables, and HYPERLINK fields; saves cleanly as `.docx`).
- **Editable Markdown preview & ResoMD workflows:** Resizable split pane (double-click divider to
  reset 50/50, `⌘1`/`⌘2`/`⌘3` view shortcuts), block-level bidirectional smooth scroll sync with
  edge clamping, in-place editing of every rendered block (headings, paragraphs, interactive
  checklists, lists, blockquotes, GitHub `[!NOTE]`–`[!CAUTION]` alert callouts, aligned GFM tables,
  fenced code blocks with language/copy controls, images, footnotes, rules, `:emoji:` shortcodes),
  ASCII & Mermaid vector flowchart rendering via `<VectorGraphic>`, Markdown formatting ribbon &
  wrap/unwrap hotkeys (`⌘B`/`⌘I`/`⇧⌘X`/`⌘E`/`⌘K`), optional debounced disk auto-save, plus a
  collapsible glass sidebar with document Outline and disk browser.

## Limitations

- Password-protected legacy binary `.doc` files and embedded binary images inside `.docx`/`.odt`/`.rtf`
  are not decoded yet.
- Print on Linux is not implemented yet (browser print uses a sandboxed iframe).
