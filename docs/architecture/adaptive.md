<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# Screens of every size

A component asks how much room it has, and not what it runs on. A sidebar on a tablet can be
narrower than a phone, and a window beside another one is no device at all.

## The environment

`KgxUiProvider` hands down one `AdaptiveEnvironment` for a window: its size, safe areas, keyboard and
fold, the size of text, the writing direction, what a person asked for (contrast, less motion, less
transparency) and how they put things in. In a browser it is measured. In an app `@kgx/renderer-mobile`
reads it from the system. The `adaptive` property takes another source, or facts to lay over it.

| Tool                                                                       | For                                                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `useAdaptive(select)`                                                      | One answer from the environment. The component is drawn again when the answer changes     |
| `useWindowAdaptive(select)`                                                | The same about the window, for what lies over all of it                                   |
| `useAdaptiveValue`, `useBreakpoint`                                        | A value for each breakpoint, input or device                                              |
| `AdaptiveContainer`                                                        | Everything inside answers to the room of this box, hooks and `sm` to `2xl` styles as well |
| `useNarrow`, `useColumns`, `AdaptiveRow`                                   | A row that becomes a column, and as many columns as fit                                   |
| `AdaptiveScope`                                                            | A window inside of the window, for previews and tests                                     |
| `navigationPanes`, `overlayPresentation`, `minimumTarget`, `fitByPriority` | The rules that components share, in `@kgx/ir`                                             |

Three rules keep it calm. A container takes its width from its parent and never from its children, so
content cannot change the room it reacts to. Children stay mounted at every size, so a draft, the
focus and the place in a list survive a rotation. And a component selects an answer, such as
`breakpoint`, and not the measurement behind it.

`device` is a hint about conventions: how far away a person sits, or whether Back exists. A layout
that asks for it instead of the room is wrong in the next window.

## What changes with the room

- A dialog is a sheet in a narrow window that is touched. A popover is a sheet there too, a panel on a
  TV and the whole screen of a watch.
- `TabShell` is the frame of an app on a phone: floating tabs, a bar at the top, safe areas and the
  keyboard. `NavigationSplitView` shows one, two or three panes, and keeps content off a hinge.
- A data grid that does not fit becomes a list with the same rows, selection and sorting.
- A bar of choices scrolls when it is too long, and a grid wraps.

For a TV there are components of their own, with `RemoteShell` around them. The focus belongs to the
system. A watch runs no JavaScript, so its components are in `@kgx/watch`.

## Direction

`layout.writingDirection` turns a part of a page around in a browser and in React Native, and
`direction` of the environment tells components. Paddings and positions are still left and right, so a
component that is not symmetrical does not turn itself around yet. KGX Native lays everything out from
left to right.

## One outline

A surface has one edge. It is a border, or the rim of its glass, or its shadow, and never two of them,
and a surface does not lie on another one of the same size. `pnpm parity` looks at every scene and
fails when it finds two.

## Overscroll

Every scroll surface goes past its edge with resistance and comes back on a damped spring. `overscroll`
of the provider sets it for a tree and `ScrollView` for itself: `resistance`, `maxTravel` and
`response`, or `false`. Less motion turns it off. KGX Native moves the picture of the content and lays
nothing out for it. A phone keeps the physics of its system.

## Looking at it

Studio shows any component in the window of a phone, a foldable, half of a tablet, a TV or a watch, in
a part of that window, with a keyboard on the screen and from right to left: open a component and
choose under "Preview". `examples/timers` is one product for all of them.

[Parity](parity.md) compares the renderers. `pnpm parity` does it at rest and with the first menu
open. `pnpm parity --conditions` does it in five more ways: in high contrast without transparency,
with the focus on the first control, with a finger or a mouse held down, with type one and a half
times as large, and from right to left.

## From right to left

A row turns over by itself. `KgxIcon` turns the arrows and chevrons that are named by their side, and
in tabs, menus, calendars and choices the arrow key that points at an item goes to it. Code, one-time
codes and times stay from left to right. A slider and a chart do too. KGX Native has no writing
direction yet and lays everything out from left to right.
