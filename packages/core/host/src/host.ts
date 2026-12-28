/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import type { HapticInput } from '@kgx/haptics';
import type { HostTextProps, HostHeadingProps } from './typography.js';
export type { HostTextProps, HostHeadingProps } from './typography.js';
import type { HostScrollLinks, HostScrollViewProps } from './host-scroll.js';
export type { HostScrollLinks, HostScrollViewProps } from './host-scroll.js';
import type { HostRangeInputProps } from './host-range.js';
export type { HostRangeInputProps } from './host-range.js';
import type { GlassRimStyle, ShaderRegistry, UiMotionSpec, UiStyleSpec } from '@kgx/ir';
import type { HostDialogFrameProps } from './dialog.js';
import type { HostMirrors, HostMirrorSource } from './mirror.js';
import type { HostFocusGroupProps } from './focus-group.js';
import type { HostPlaceholderProps } from './placeholder.js';
import type { RenderContext } from './contract.js';
import type {
  HostBlurEvent,
  HostBounds,
  HostBoxSemantic,
  HostDataAttrs,
  HostKeyEvent,
  HostPointerEvent,
  HostScrollEvent,
  HostSurfaceTokens,
  HostTouchEvent,
} from './host-events.js';
import type {
  HostCaretProps,
  HostCanvasProps,
  HostImageProps,
  HostProgressiveBlurProps,
  HostSurfacePointerEvent,
  HostSurfaceWheelEvent,
  HostVariableBlurProps,
  HostVectorProps,
  HostVideoProps,
} from './host-media.js';

export type {
  HostBlurEvent,
  HostBounds,
  HostBoxSemantic,
  HostDataAttrs,
  HostKeyEvent,
  HostPointerEvent,
  HostScrollEvent,
  HostSurfaceTokens,
  HostTextSemantic,
  HostTouchEvent,
} from './host-events.js';
export type {
  HostCanvasProps,
  HostImageProps,
  HostProgressiveBlurProps,
  HostSurfacePointerEvent,
  HostSurfaceWheelEvent,
  HostVariableBlurProps,
  HostVectorCircle,
  HostVectorClipPath,
  HostVectorGradient,
  HostVectorLine,
  HostVectorMask,
  HostVectorPath,
  HostVectorProps,
  HostVectorRect,
  HostVectorText,
  HostVideoEvent,
  HostVideoAudioState,
  HostVideoProps,
} from './host-media.js';

export interface ImperativeLayerValues {
  readonly left?: number;
  readonly top?: number;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly opacity?: number;
  readonly scale?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
}

export interface HostMotionLayerHandle {
  set(values: ImperativeLayerValues): void;
  settle?(): void;
}

export interface HostBoxProps extends HostMirrorSource, HostScrollLinks {
  readonly onBoundsChange?: (bounds: HostBounds) => void;
  readonly onLayout?: (size: { readonly width: number; readonly height: number }) => void;
  readonly id?: string;
  readonly className?: string;
  readonly semantic?: HostBoxSemantic;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly motion?: UiMotionSpec;
  readonly motionLayer?: ImperativeLayerValues;
  readonly motionLayerRef?: React.Ref<HostMotionLayerHandle>;
  readonly layoutTransition?: string;
  /**
   * Glass beside this box shows it blurred. Most platforms blur whatever is behind a view. Android
   * blurs a picture of one view, so a layout with glass over a page names the page.
   */
  readonly backdropSource?: boolean;
  readonly role?: string;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly hidden?: boolean;
  readonly inert?: boolean;
  readonly disabled?: boolean;
  readonly draggable?: boolean;
  readonly ariaLabel?: string;
  readonly ariaLabelledBy?: string;
  readonly ariaDescribedBy?: string;
  readonly ariaModal?: boolean;
  readonly layerFrame?: boolean; // Holds a dialog and moves with it: hears a press in the dialog.
  readonly ariaMultiSelectable?: boolean;
  readonly ariaHidden?: boolean;
  readonly ariaBusy?: boolean;
  readonly ariaSelected?: boolean;
  readonly ariaExpanded?: boolean;
  readonly ariaLevel?: number;
  readonly ariaLive?: 'polite' | 'assertive' | 'off';
  readonly ariaSort?: 'none' | 'ascending' | 'descending' | 'other';
  readonly ariaKeyShortcuts?: string;
  readonly ariaValueMin?: number;
  readonly ariaValueMax?: number;
  readonly ariaValueNow?: number;
  readonly dataKind?: string;
  readonly dataAttrs?: HostDataAttrs;
  readonly boxRef?: React.Ref<unknown>;
  readonly onPress?: () => void;
  readonly stopPropagation?: boolean;
  readonly onBackdropPress?: () => void;
  readonly onPointerDown?: () => void;
  readonly onPointerDownEvent?: (event: HostSurfacePointerEvent) => void;
  readonly onPointerMoveEvent?: (event: HostSurfacePointerEvent) => void;
  readonly onPointerUpEvent?: (event: HostSurfacePointerEvent) => void;
  readonly onPointerCancel?: () => void;
  readonly onWheelEvent?: (event: HostSurfaceWheelEvent) => void;
  readonly onScroll?: (event: HostScrollEvent) => void;
  readonly onTouchStart?: (event: HostTouchEvent) => void;
  readonly onTouchMove?: () => void;
  readonly onSecondaryPress?: (point?: { readonly x: number; readonly y: number }) => void;
  readonly onContextMenu?: (event: React.MouseEvent<HTMLElement>) => void;
  readonly onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onDragEnd?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onDrop?: (event: React.DragEvent<HTMLElement>) => void;
  readonly onPointerDownCapture?: (event: HostPointerEvent) => void;
  readonly onPointerEnter?: () => void;
  readonly onPointerLeave?: () => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
  readonly onFocusCapture?: () => void;
  readonly onBlurCapture?: (event: HostBlurEvent) => void;
  readonly onDragStartCapture?: () => void;
  readonly onDragEndCapture?: () => void;
  readonly children?: React.ReactNode;
}

export type HostGlassRimProps = GlassRimStyle;

export interface HostPressableProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly type?: 'button' | 'submit' | 'reset';
  readonly form?: string;
  readonly role?: string;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly ariaLabel?: string;
  readonly ariaLabelledBy?: string;
  readonly ariaBusy?: boolean;
  readonly ariaCurrent?: 'page' | 'step' | 'location' | 'date' | 'time' | boolean;
  readonly ariaHasPopup?: 'menu' | 'listbox' | 'tree' | 'grid' | 'dialog' | boolean;
  readonly ariaChecked?: boolean;
  readonly ariaSelected?: boolean;
  readonly ariaPressed?: boolean;
  readonly ariaExpanded?: boolean;
  readonly ariaKeyShortcuts?: string;
  readonly ariaControls?: string;
  readonly ariaActiveDescendant?: string;
  readonly ariaRequired?: boolean;
  readonly ariaInvalid?: boolean;
  readonly disabled?: boolean;
  readonly stopPropagation?: boolean;
  readonly pressableRef?: React.Ref<unknown>;
  readonly dataKind?: string;
  readonly dataVariant?: string;
  readonly dataAttrs?: HostDataAttrs;
  readonly onActivate?: (event?: { readonly source: HapticInput }) => void;
  readonly onPress?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  readonly onDoublePress?: () => void;
  readonly onSecondaryPress?: () => void;
  readonly onContextMenu?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
  readonly onKeyUp?: (event: HostKeyEvent) => void;
  /** The focus begins here when the screen appears, on a system that places it by itself. */
  readonly preferredFocus?: boolean;
  readonly onPointerEnter?: () => void;
  readonly onPointerLeave?: () => void;
  readonly onPointerDown?: () => void;
  readonly onPointerUp?: () => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly children?: React.ReactNode;
}

export interface HostTextInputProps extends HostPlaceholderProps {
  readonly id?: string;
  readonly name?: string;
  readonly value: string;
  readonly inputType?:
    | 'text'
    | 'password'
    | 'email'
    | 'url'
    | 'number'
    | 'search'
    | 'color'
    | 'date'
    | 'time'
    | 'datetime-local';
  readonly inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  readonly pattern?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number | 'any';
  readonly maxLength?: number;
  readonly autoComplete?: string;
  readonly autoCapitalize?: string;
  readonly spellCheck?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly autoFocus?: boolean;
  readonly role?: string;
  readonly ariaLabel?: string;
  readonly ariaInvalid?: boolean;
  readonly ariaAutoComplete?: 'none' | 'inline' | 'list' | 'both';
  readonly ariaExpanded?: boolean;
  readonly ariaControls?: string;
  readonly ariaActiveDescendant?: string;
  readonly ariaRequired?: boolean;
  readonly suggestions?: readonly (string | { readonly value: string; readonly label?: string })[];
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly inputRef?: React.Ref<unknown>;
  readonly onChange?: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
}

export interface HostSelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface HostSelectProps {
  readonly id?: string;
  readonly tabIndex?: number;
  readonly ariaHidden?: boolean;
  readonly name?: string;
  readonly value: string;
  readonly values?: readonly string[];
  readonly multiple?: boolean;
  readonly options: readonly HostSelectOption[];
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly ariaLabel?: string;
  readonly ariaInvalid?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly onChange?: (value: string) => void;
  readonly onMultiChange?: (values: string[]) => void;
  readonly onReset?: () => void;
}

export interface HostCheckboxProps {
  readonly id?: string;
  readonly name?: string;
  readonly checked: boolean;
  readonly indeterminate?: boolean;
  readonly disabled?: boolean;
  readonly stopPropagation?: boolean;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (checked: boolean) => void;
}

export interface HostFileInputProps {
  readonly id?: string;
  readonly accept?: string;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onFileChange?: (file: File | undefined) => void;
}

export interface HostLinkProps {
  readonly id?: string;
  readonly href: string;
  readonly target?: string;
  readonly rel?: string;
  readonly className?: string;
  readonly title?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}

export interface HostDividerProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly isDecorative?: boolean;
}
export interface HostFormProps {
  readonly id?: string;
  readonly className?: string;
  readonly noValidate?: boolean;
  readonly style?: UiStyleSpec;
  readonly onSubmit?: () => void;
  readonly children?: React.ReactNode;
}

export interface HostTextAreaProps extends HostPlaceholderProps {
  readonly id?: string;
  readonly name?: string;
  readonly value: string;
  readonly rows?: number;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly spellCheck?: boolean;
  readonly customValidity?: string;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly textAreaRef?: React.Ref<unknown>;
  /**
   * The field only takes text in, for an editor that draws the text itself. The engine then sends
   * every key to `onKeyDown`; in a page `preventDefault` keeps a key from the field.
   */
  readonly bareKeys?: boolean;
  readonly onChange?: (value: string) => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
}

export interface HostCodeProps {
  readonly id?: string;
  readonly className?: string;
  readonly title?: string;
  readonly ariaLabel?: string;
  readonly style?: UiStyleSpec;
  readonly block?: boolean;
  readonly children?: React.ReactNode;
}

export interface HostDisclosureProps {
  readonly id?: string;
  readonly className?: string;
  readonly summary: React.ReactNode;
  readonly defaultOpen?: boolean;
  readonly onToggle?: (open: boolean) => void;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/**
 * Draws a node over the app. What is not modal leaves the page under it in reach. A window of the
 * system has the writing direction of the system, so a layer is told the one of the page.
 */
export type PortalPort = (
  node: React.ReactNode,
  options?: { readonly modal?: boolean; readonly direction?: 'ltr' | 'rtl' },
) => React.ReactNode;

export interface HostPopoverProps {
  readonly viewportLayer?: boolean;
  /** Viewport coordinates for pointer-anchored menus. */
  readonly anchorPoint?: { readonly x: number; readonly y: number };
  readonly id?: string;
  readonly open: boolean;
  readonly closing?: boolean;
  readonly placement: 'top' | 'bottom' | 'left' | 'right';
  readonly placementStrategy?: 'flip' | 'more-space';
  readonly align?: 'start' | 'center' | 'end';
  readonly className?: string;
  readonly portal?: PortalPort;
  readonly onOpenChange: (open: boolean) => void;
  readonly onResolvedPlacementChange?: (placement: 'top' | 'bottom' | 'left' | 'right') => void;
  readonly anchorStyle: UiStyleSpec;
  readonly surfaceStyle: UiStyleSpec;
  readonly trigger: React.ReactNode;
  readonly children: React.ReactNode;
}

/**
 * Application-specific leaves, added through declaration merging so domain widgets stay out of the
 * framework contract: `declare module '@kgx/host' { interface UiHostExtensions { … } }`.
 */
export interface UiHostExtensions {}

/**
 * Pure platform host adapter contract.
 * Every TSX component in `@kgx/ui` delegates leaf rendering strictly through `UiHostAdapter`,
 * keeping components 100% free of direct HTML/DOM tags so the exact same component tree can
 * target React DOM, React Native, or a custom native Rust/C++ GPU renderer from scratch.
 */
export interface UiHostAdapter extends UiHostExtensions, HostMirrors {
  readonly target: 'react-dom' | 'react-native' | 'native-ir' | 'custom';
  renderBox(props: HostBoxProps, context: RenderContext): React.ReactElement;
  renderText(props: HostTextProps, context: RenderContext): React.ReactElement;
  renderHeading(props: HostHeadingProps, context: RenderContext): React.ReactElement;
  renderPressable(props: HostPressableProps, context: RenderContext): React.ReactElement;
  renderRangeInput(props: HostRangeInputProps, context: RenderContext): React.ReactElement;
  renderTextInput(props: HostTextInputProps, context: RenderContext): React.ReactElement;
  renderTextArea(props: HostTextAreaProps, context: RenderContext): React.ReactElement;
  renderCaret(props: HostCaretProps, context: RenderContext): React.ReactElement;
  renderSelect(props: HostSelectProps, context: RenderContext): React.ReactElement;
  renderCheckbox(props: HostCheckboxProps, context: RenderContext): React.ReactElement;
  renderFileInput(props: HostFileInputProps, context: RenderContext): React.ReactElement;
  renderScrollView(props: HostScrollViewProps, context: RenderContext): React.ReactElement;
  renderImage(props: HostImageProps, context: RenderContext): React.ReactElement;
  renderProgressiveBlur?(
    props: HostProgressiveBlurProps,
    context: RenderContext,
  ): React.ReactElement;
  renderVariableBlur?(props: HostVariableBlurProps, context: RenderContext): React.ReactElement;
  renderVector(props: HostVectorProps, context: RenderContext): React.ReactElement;
  renderVideo(props: HostVideoProps, context: RenderContext): React.ReactElement;
  renderCanvas(props: HostCanvasProps, context: RenderContext): React.ReactElement;
  renderLink(props: HostLinkProps, context: RenderContext): React.ReactElement;
  renderDivider(props: HostDividerProps, context: RenderContext): React.ReactElement;
  renderForm(props: HostFormProps, context: RenderContext): React.ReactElement;
  renderCode(props: HostCodeProps, context: RenderContext): React.ReactElement;
  renderDisclosure(props: HostDisclosureProps, context: RenderContext): React.ReactElement;
  renderPopover?(props: HostPopoverProps, context: RenderContext): React.ReactElement;
  renderGlassRim?(props: HostGlassRimProps, context: RenderContext): React.ReactElement | null;
  renderShaderDefs?(registry: ShaderRegistry): React.ReactElement | null;
  /** Only where the system walks the focus by itself, as on a TV. */
  renderFocusGroup?(props: HostFocusGroupProps, context: RenderContext): React.ReactElement;
  subscribeEscape?(onEscape: () => void): () => void;
}

export type UiContentHost = Pick<
  UiHostAdapter,
  'renderBox' | 'renderText' | 'renderPressable' | 'renderVector'
> &
  Partial<
    Pick<
      UiHostAdapter,
      | 'renderCanvas'
      | 'renderCaret'
      | 'renderCheckbox'
      | 'renderCode'
      | 'renderDisclosure'
      | 'renderDivider'
      | 'renderFileInput'
      | 'renderFocusGroup'
      | 'renderForm'
      | 'renderGlassRim'
      | 'renderHeading'
      | 'renderImage'
      | 'renderLink'
      | 'renderPopover'
      | 'renderProgressiveBlur'
      | 'renderVariableBlur'
      | 'renderRangeInput'
      | 'renderScrollView'
      | 'renderSelect'
      | 'renderTextArea'
      | 'renderTextInput'
      | 'renderVideo'
    >
  > &
  Partial<UiHostExtensions & HostMirrors> & {
    readonly nativeInteractiveStates?: boolean;
    /** How this host draws over the whole window, unless the app has a way of its own. */
    readonly portal?: PortalPort;
    /** A popover is a window of its own that takes the keyboard, so a field that lists goes into it. */
    readonly popoverTakesKeyboard?: boolean;
    renderDialogFrame?(props: HostDialogFrameProps, context: RenderContext): React.ReactElement;
  };
