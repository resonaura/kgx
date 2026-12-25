/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { EventPayload } from "../index.js"
import type {
  DebugFrameOverlayMode,
  DebugFrameOverlayStats,
  ElementBounds,
  HighlightMatch,
  ImagePixelFormat,
  NativeRenderer,
  NativeScrollState,
  PathPromptOptions,
  PerfMetrics,
} from "./host.js"

export type TouchPhase = "started" | "moved" | "ended" | "cancelled"

export interface NativeTestRendererApi extends NativeRenderer {
  dispose(): void
  promptForPaths(options?: PathPromptOptions): Promise<string[] | null>
  writeToClipboard(text: string): void
  readFromClipboard(): string | null
  flush(): void
  drainEvents(): EventPayload[]
  simulateKeystrokes(keystrokes: string): void
  focusElement(elementId: number): void
  focusNext(): void
  focusPrevious(): void
  getFocusedElementId(): number | null
  focusNextWithin(elementId: number): void
  focusPreviousWithin(elementId: number): void
  setWindowKeyEvents(keyDown: boolean, keyUp: boolean, eventId: number): void
  setWindowSelectionChange(enabled: boolean, eventId: number): void
  simulateKeyDown(keystroke: string, isHeld?: boolean): void
  simulateKeyUp(keystroke: string): void
  simulateClick(x: number, y: number, button?: number, modifiers?: string): void
  simulateScrollWheel(
    x: number,
    y: number,
    deltaX: number,
    deltaY: number,
    modifiers?: string,
    touchPhase?: TouchPhase,
  ): void
  simulateMouseMove(x: number, y: number, pressedButton?: number, modifiers?: string): void
  simulateMouseExit(x: number, y: number): void
  simulateMouseDown(x: number, y: number, button: number, modifiers?: string): void
  simulateMouseUp(x: number, y: number, button: number, modifiers?: string): void
  simulateFileDrop(x: number, y: number, paths: string[]): void
  getTreeJson(): string
  getA11yTree(): string
  getAutomationTree(): string
  getRetainedElementCount(): number
  getElementBounds(elementId: number): ElementBounds | null
  getLayoutBounds(elementId: number): ElementBounds | null
  getPublishedElementBounds(elementId: number): ElementBounds | null
  getElementsAt(x: number, y: number): number[]
  clockPause(): number
  clockSet(nowMs: number): number
  clockFastForward(deltaMs: number): number
  clockResume(): number
  advanceTime(milliseconds: number): void
  getRootId(): number | null
  getWindowSize(): { width: number; height: number }
  getAllText(): string[]
  scrollTo(elementId: number, x: number, y: number): void
  scrollToItem(elementId: number, index: number, offsetInItem?: number): void
  scrollIntoView(elementId: number): void
  setImage(elementId: number, bytes: Buffer | Uint8Array): void
  /** Make a TrueType or OpenType font usable by `fontFamily`. */
  registerFont(bytes: Buffer | Uint8Array): void
  /** Lists every font family currently available to the platform text system. */
  listFonts(): string[]
  setImagePixels(
    elementId: number,
    width: number,
    height: number,
    pixels: Buffer | Uint8Array,
    format?: ImagePixelFormat,
  ): void
  getScrollOffset(elementId: number): number[] | null
  getScrollState(scrollId: string): NativeScrollState | null
  scrollToId(scrollId: string, x: number, y: number): boolean
  setMotionValue(id: string, value: number): void
  getMotionValue(id: string): number | null
  animateMotionValue(id: string, specJson: string): void
  configureMotionValue(id: string, configJson: string): void
  getPerfMetrics(): PerfMetrics
  resetPerfMetrics(): void
  setIncrementalRendering(enabled?: boolean | null): boolean
  isIncrementalRenderingEnabled(): boolean
  getListScrollTop(elementId: number): number[] | null
  setDebugFrameOverlay(mode: DebugFrameOverlayMode): string
  getDebugFrameOverlay(): string
  cycleDebugFrameOverlay(): string
  resetDebugFrameOverlayStats(): void
  getDebugFrameOverlayStats(): DebugFrameOverlayStats
  dragSelect(x1: number, y1: number, x2: number, y2: number): void
  getSelectedText(): string | null
  getPaintedText(): string[]
  getPaintedHighlights(): HighlightMatch[]
  getSyntaxCacheStats(): number[]
  clearSelection(): void
  captureScreenshot(path: string): void
  presentFrame(): void
}
