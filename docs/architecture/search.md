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
