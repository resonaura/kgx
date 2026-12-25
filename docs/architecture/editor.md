<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# Editor

Editor is a document and code editor program of `@kgx/desktop`
(`packages/components/desktop/src/programs/editor`), modeled on macOS TextEdit and extended for
modern code, Markdown, and rich-document workflows. It is built strictly from KazumiGX primitives
and theme tokens so it renders identically over the Browser DOM and the KazumiGX WASM/Native engine.

## Parts

| Folder    | Responsibility                                                                                  |
| --------- | ----------------------------------------------------------------------------------------------- |
| `model`   | Document state, runs, selections, editing, smart indentation, language detection, find, outline |
| `formats` | Pure TypeScript codecs for `.rtf`, `.docx`, `.doc` (OLE2), `.odt`, `.html`, `.md`, and `.txt`   |
| `surface` | Renderer-neutral rich and syntax-highlighted code surfaces with hanging-indent soft wrap        |
| `view`    | Unified glass header, multi-tab strip, formatting ribbon, ruler, sidebar, preview, status bar   |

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
- **Markdown split preview & outline:** Live side-by-side or full preview built with KGX primitives
  and `<CodeHighlight>`, plus a collapsible glass sidebar with document Outline and disk browser.

## Limitations

- Password-protected legacy binary `.doc` files and embedded binary images inside `.docx`/`.odt`/`.rtf`
  are not decoded yet.
- Print on Linux is not implemented yet (browser print uses a sandboxed iframe).
