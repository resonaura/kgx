<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# Notes

Notes is a program of `@kgx/desktop` (`packages/components/desktop/src/programs/notes`). It is made
of KGX components only, so it looks the same over the DOM and over the engine.

## Parts

| Folder    | What it has                                                                       |
| --------- | --------------------------------------------------------------------------------- |
| `text`    | Blocks, what is chosen, edits, Markdown, HTML and sums. Plain functions, no React |
| `library` | Notes, folders, tags, search, locks, and the file they are saved in               |
| `editor`  | Draws the blocks, finds the place of a letter, takes keys and the clipboard       |
| `view`    | Sidebar, list, gallery, toolbar, format panel and dialogs                         |

`NotesSession` holds what the person does. `NotesHost` is what the system gives: files, clipboard,
links, print. A page and a Linux program have a host each.

A hidden text field takes what is typed, so input methods and dead keys work. The letters are boxes
of their own. The caret is `TextCaret`, the caret of KGX that every field has.

## Saving

- The library is one JSON file, written 400 ms after a change and when the program ends.
- A library that cannot be read is left alone. The program says so and saves nothing over it.
- When a write fails, the reason stays in the window until a write succeeds.
- Pictures and files are in the library as data. A file may have up to 20 MB, and a browser may give
  a page less than that for everything.
- A locked note is sealed with AES-GCM and a key made from its password (PBKDF2, SHA-256, 310 000
  rounds). Its title stays readable. **Files in it are not encrypted.** A lost password cannot be
  recovered.

## Acceptance

Tested means an automated test; seen means looked at in a browser; built means neither.

| What                                                                        | State  |
| --------------------------------------------------------------------------- | ------ |
| Title, heading, subheading, body, monostyled                                | tested |
| Bold, italic, underline, strike                                             | tested |
| Five highlights; links                                                      | seen   |
| Bulleted, dashed, numbered lists; indents; quotes                           | tested |
| Checklists; done items go down with what belongs to them                    | tested |
| Lines that begin with `*`, `-`, `1.`, `[]` or `#` become lists and headings | tested |
| Undo and redo, by word and pause                                            | tested |
| Tables: 2×2 at first, Tab goes on and adds a row, rows and columns          | seen   |
| Pictures and files                                                          | built  |
| Sums: `2 × 3 =`, and names such as `rent = 900`                             | tested |
| Folders, smart folders, tags                                                | tested |
| Pin, move, duplicate, recently deleted for 30 days, recover                 | tested |
| Sort, group by date                                                         | tested |
| Gallery                                                                     | seen   |
| All files of a folder                                                       | built  |
| Search in all notes, find in one                                            | tested |
| Lock with a password                                                        | tested |
| Import of Markdown and text; export as Markdown, web page and text          | tested |
| Print                                                                       | built  |
| Notes are there again after a restart                                       | tested |

## Left out

These need a server, a device or a service that is not there. The program does not offer them.

- Sync between devices, shared notes and writing together.
- Sound recordings, drawings by hand and scans.
- Unlocking by fingerprint.
- A quick note from anywhere in the system.
- Dragging notes to folders: "Move To" does it.
- Print on Linux.
