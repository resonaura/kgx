# Search of the desktop

`@kgx/desktop` draws the search and knows only `SearchPort` (`src/core/search.ts`): `find` tells its hits each
time there are more, `chose` says which one the person took. Without a port programs are found by name.
`@kgx/yuzu-search` is the port that both the page and the computer use. It has no React.

## Ranking

- `matchName` of `@kgx/shell` gives a score from 0 to 1: the name itself, its beginning, a word, initials,
  a part of it, one or two slips. Letters typed in another keyboard layout count a little less.
- Hits are ordered by the score in steps of a tenth, then by the habit of the person for this query
  (it halves in 14 days), then by the priority of the provider.
- Groups come in the order of their best hit, with five hits in each at most.

## Providers

All are asked at once. A new query aborts the one before, and an answer that comes late is dropped. One that
fails is reported and left out. `ownProviders` has the answers (sums, bases, units, times, days, colours,
signs), new notes, events and timers, programs, notes, events, settings, commands, windows, files and the web.

`SearchHost` is what they need of the system. What it leaves out is not searched. Of a locked note only the
title is ever known. Files are walked on the page (`walk`).

## Links between programs

A program gets `yuzu:<kind>/<name>` in the place of a file (`programs/links.ts`): a note, a time of an event, a
page of the settings, or a note or an event to write down. The program that owns the data writes it, so two
never write at once. Links come from outside: what cannot be read does nothing.

## On a computer

`apps/yuzuos/src/services/search.ts` puts the search on the data of the person:

- Files are in an index (`@kgx/yuzu-search/node`, SQLite with FTS5: names, and the text of small files). It
  is looked through in a thread of low priority when the shell begins and when a search begins more than a
  minute after the last time. What is hidden, and what the settings leave out, is not in it. The file is a
  cache: without it, it is made anew.
- Notes and events are read from the databases of their programs, which alone write them.
- Opening a file asks what program opens its kind, as Files does.

## Beyond the computer

Both are off until the person switches them on in Settings, Search.

- **Rates of currencies** are fetched all at once, once a day; the query is not sent (`src/rates.ts`).
- **The assistant** (`src/assistant.ts`) is any server that speaks as those of OpenAI do. A question goes
  there when Enter is pressed on it, never while it is written. Only `https`, or this computer. Notes go with
  it only after a yes for that very address, and locked ones never. The key is in the keyring of the system:
  the settings write it with `desktop.keepKey`, no program can read it, and another address forgets it.

## Programs that search

A bundle names words in `Yuzu.toml`: `search = ["wiki"]`. After `wiki cats` the search offers to open the
program with `yuzu:search/cats`. If the program runs and has `search(query)`, what it returns within three
seconds is shown as well, and comes back to `open` as `yuzu:found/<key>`. A search starts no program, and what a
program answers is checked like anything from outside.
