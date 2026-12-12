# The component catalogue

`kgx catalogue` (K9.1a, ADR 0006) describes every component a package exports so bindings for
other languages can be generated instead of written. TypeScript stays the source:
`bindings/catalogue.json` is regenerated with `pnpm catalogue`, and a test fails when it no
longer matches the sources of `@kgx/ui`, `@kgx/charts`, `@kgx/terminal` and `@kgx/app`.
`bindings/coverage.md` lists what only TypeScript can set.

## How it reads the sources

The project's own TypeScript 7, through its API (`typescript/unstable/sync`), so the catalogue
sees what `tsc` checks. An export is a component when it is capitalised and React can call it: a
function, `memo` or `forwardRef` result, or context provider returning a React element. Several
names for one declaration become one entry with `aliases`. Literal defaults come from the
component's own destructuring (`variant = 'plain'`).

## Props

| TypeScript                              | Catalogue                                       |
| --------------------------------------- | ----------------------------------------------- |
| `string`, `number`, `boolean`, `null`   | the same kind                                   |
| `any`, `unknown`                        | `json`                                          |
| literal unions                          | `enum` (TypeScript 7 orders the members itself) |
| interfaces, object types, `Readonly<…>` | `record`; named ones once in `types`, as `ref`  |
| arrays, tuples, string index signatures | `list`, `tuple`, `map`                          |
| `Uint8Array`, `ArrayBuffer`             | `bytes`                                         |
| `ReactNode`, `ReactElement`             | a slot; inside a value, `node`                  |
| callbacks whose result React ignores    | an event; inside a value, `event`               |
| `ref?: Ref<Handle>`                     | the handle's methods                            |

Optional props stay optional; a written union keeps its named members (`string | ColorValue`).
Union members that cannot cross are left to TypeScript when another member can (a material's
class form beside its data form). React's, the DOM's and KGX's own event objects are omitted from
an event's payload and listed in `omitted`.

TypeScript-only, with the reason: functions that return values (render props, formatters),
class instances, React refs, platform types (`File`, `AsyncIterable`), and bigints. A component
with a required TypeScript-only prop is marked unavailable.

## Services

A package names its service root in `package.json`: `"kgx": { "services": "AppHost" }`. Each
property of the root is a service; one holding other services nests them with a dotted name
(`dialogs.files`), and one holding only values (`platform`) lists its fields as properties. Members
are told apart by shape: a call (async when it returns a promise), a subscription when it takes
one listener and returns an unsubscribe function (`awaited` when the listener may return a
promise, as `onBeforeQuit`), or a value. All 14 services of `@kgx/app` cross.

## Limits

Generic components are read with their type parameters' constraints. Recursive types stay finite through named
references; an anonymous recursive type is cut at depth 12 and reported.
