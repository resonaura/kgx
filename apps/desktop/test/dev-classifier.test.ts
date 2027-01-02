/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { classifyWorkspaceChange } from '../server/classifier.js';

describe('selective atomic dev server file classifier', () => {
  it('routes program changes to atomic per-program hot-swap without full reboot', () => {
    expect(
      classifyWorkspaceChange('packages/components/desktop/src/programs/movies/home.tsx'),
    ).toMatchObject({ scope: 'program', programId: 'cinema' });

    expect(
      classifyWorkspaceChange('packages/components/desktop/src/programs/stocks/view/news.tsx'),
    ).toMatchObject({ scope: 'program', programId: 'stocks' });

    expect(
      classifyWorkspaceChange('packages/components/desktop/src/settings/workspace.tsx'),
    ).toMatchObject({ scope: 'program', programId: 'settings' });
  });

  it('routes shell/UI/theme edits to in-place shell-ui reload keeping the native window open', () => {
    expect(classifyWorkspaceChange('packages/components/desktop/src/view/above.tsx').scope).toBe(
      'shell-ui',
    );
    expect(
      classifyWorkspaceChange('packages/components/ui/src/primitives/kit/segments.tsx').scope,
    ).toBe('shell-ui');
    expect(classifyWorkspaceChange('apps/desktop/src/ui/host-controls.tsx').scope).toBe('shell-ui');
  });

  it('isolates host service restarts, proxy hot-reloads, native Rust warnings, and ignores artifacts', () => {
    expect(classifyWorkspaceChange('apps/desktop/src/host/sandbox.ts').scope).toBe('host-service');
    expect(classifyWorkspaceChange('packages/yuzu/host/src/local/sandbox.ts').scope).toBe(
      'host-service',
    );
    expect(classifyWorkspaceChange('packages/yuzu/monitor/src/read/darwin.ts').scope).toBe(
      'host-service',
    );
    expect(classifyWorkspaceChange('apps/desktop/server/proxy-policy.ts').scope).toBe('proxy');
    expect(classifyWorkspaceChange('crates/engine/packages/native/src/renderer.rs').scope).toBe(
      'native-rust',
    );
    expect(classifyWorkspaceChange('apps/desktop/dist/bundle.js').scope).toBe('ignore');
    expect(classifyWorkspaceChange('apps/desktop/test/proxy.test.ts').scope).toBe('ignore');
  });
});
