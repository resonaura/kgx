# ADR 0002 — `kgx` CLI and project templates

Status: **proposed** (K8.10)

## Context

`kgx` (`apps/cli`) only compiles stylesheets and is not published. The owner wants new projects
and features from the command line: `kgx create cross|mobile|web|desktop|empty`, `kgx init`,
`kgx add <feature>` and `kgx platform add <platform>`. Packages live on the KazumiGX registry
(`https://npm.rsnra.com/`), not npmjs, so a first run cannot assume any setup.

Haus is the working reference for each target: web is Vite + React + the DOM renderer; the native
desktop runs `@kgx/react`'s `render()` on the `@kgx/native` engine under Bun; mobile is Expo with
`@kgx/renderer-mobile`.

## Decision

1. **Distribution.** `@kgx/cli` (bin `kgx`) is published with every release, at the same version
   as the other packages. A first run needs no configuration:
   `npm exec --registry=https://npm.rsnra.com/ @kgx/cli -- create my-app --template web`
   (the registry proxies npmjs for everything else).
2. **Templates ship inside the CLI** (`apps/cli/templates/<name>/`). At creation every `@kgx/*`
   dependency is written as the CLI's own version, so a project starts on one consistent release.
   Nothing is fetched besides packages. Each project gets `.npmrc` with the `@kgx` registry and,
   for pnpm, `@kgx/*` in `minimumReleaseAgeExclude`.
3. **Templates** share one `src/app.tsx` written with `@kgx/ui`, themed with Mizu by default:
   - `web`: Vite, React, `@kgx/renderer-dom`;
   - `desktop`: the native engine (`@kgx/react` + `@kgx/native`), no Electron;
   - `mobile`: Expo, React Native, `@kgx/renderer-mobile`;
   - `cross`: one workspace with `app/` (shared UI) and `web/`, `desktop/`, `mobile/` targets;
   - `empty`: KGX dependencies and the shared app, no target yet.
4. **Other commands.**
   - `kgx platform add web|desktop|mobile` adds a target from the same templates, moving a
     single-target project to the `cross` layout when needed.
   - `kgx init` adds KGX to an existing React project: detects the package manager, writes
     `.npmrc`, installs `@kgx/ui` and a theme, and prints the provider to wrap the root with.
   - `kgx add <feature>` takes a fixed list (`theme <name>`, `charts`, `terminal`, `haptics`,
     `touchbar`, `retro`); each adds dependencies and at most one file. `retro` sets up the legacy
     Windows build as its own target, never inside modern bundles.
5. **Safety.** Commands never overwrite files. `--dry-run` prints the changes; a non-empty target
   directory needs `--force`.
6. **Tests.** Unit tests cover generation (file sets, version substitution, refusing to
   overwrite). `pnpm templates:check` creates every template in a temporary directory, installs
   it from the registries and runs its `build` (or `typecheck`); it needs the network, so it stays
   out of `pnpm check` and runs for each release. Once CI exists (K0.6) it also runs against the
   workspace's own packed packages before a release. Runs on devices stay NOT VERIFIED until CI
   or a person covers them.

## Consequences

- The release workflow publishes `apps/cli` too; `tooling/release/manifests.ts` must include it.
- The README gains a quick start built on `kgx create`.
- Templates change with releases; their integration tests guard them.
- The desktop template follows Haus: Bun runs `src/main.tsx` (`bun --hot` in development) and
  `bun build --compile` makes a single executable. Compiling needs a Bun plugin that embeds the
  `@kgx/native` addon; it moved from Haus's build script into KGX (`@kgx/native/bun`), and Haus
  switches to it once a release carries it. Signing and installers come later.
- `pnpm templates:check --workspace` packs the workspace (the engine with the local build) so a
  template can be checked before the KGX changes it needs are released.
