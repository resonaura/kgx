/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostFileDrops } from '@kgx/host';
import type * as React from 'react';

type Drag = React.DragEvent<HTMLElement>;
type Handlers = Record<'onDragOver' | 'onDragLeave' | 'onDrop', (event: Drag) => void>;

const hasFiles = ({ dataTransfer }: Drag): boolean => dataTransfer.types.includes('Files');

/** The three events of a page behind one: a page has to agree to a drop while it is only near. */
export function fileDropHandlers({ onFilesDrop, onFilesOver }: HostFileDrops): Partial<Handlers> {
  if (!onFilesDrop) return {};
  return {
    onDragOver: (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      onFilesOver?.(true);
    },
    onDragLeave: (event) => {
      const to = event.relatedTarget;
      // It is still over a part of this.
      if (!(to instanceof Node && event.currentTarget.contains(to))) onFilesOver?.(false);
    },
    onDrop: (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      onFilesOver?.(false);
      // The list is empty again once the event is over.
      const files = [...event.dataTransfer.files];
      onFilesDrop({ x: event.clientX, y: event.clientY, files: () => Promise.resolve(files) });
    },
  };
}
