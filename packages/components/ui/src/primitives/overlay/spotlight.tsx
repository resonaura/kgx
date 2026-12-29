/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostTextInputProps } from '@kgx/host';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  rgba,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type CaretStyleSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Pressable, Row, Text, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import { Glass } from '../kit/glass.js';
import { themedEntranceTransform, useThemedPresence } from '../kit/popup/motion.js';
import { useSay } from '../provider/language.js';

export interface SpotlightState {
  readonly value: string;
  readonly setValue: (value: string) => void;
  readonly submit: () => void;
}

export interface SpotlightProps extends Pick<
  HostTextInputProps,
  | 'id'
  | 'name'
  | 'autoFocus'
  | 'disabled'
  | 'inputRef'
  | 'onKeyDown'
  | 'onFocus'
  | 'onBlur'
  | 'placeholder'
  | 'className'
  | 'style'
> {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly 'aria-label'?: string;
  readonly onChange?: (query: string) => void;
  readonly onSubmit?: (query: string) => void;
  readonly onDismiss?: () => void;
  readonly onVoice?: () => void;
  readonly leading?: React.ReactNode;
  readonly trailing?: React.ReactNode;
  readonly caret?: CaretStyleSpec;
  readonly fieldStyle?: UiStyleSpec;
  readonly panelStyle?: UiStyleSpec;
  /** Use a custom panel when the content already supplies its own background or scrolling. */
  readonly panel?: 'glass' | 'custom';
  readonly children?: React.ReactNode | ((state: SpotlightState) => React.ReactNode);
}

/** An inline search surface. The parent owns presentation, shortcuts and the results model. */
export function Spotlight({
  value: controlled,
  defaultValue = '',
  onChange,
  onSubmit,
  onDismiss,
  onVoice,
  placeholder: ownPlaceholder,
  'aria-label': ariaLabel,
  leading,
  trailing,
  caret,
  className,
  style,
  fieldStyle,
  panelStyle,
  panel = 'glass',
  children,
  ...input
}: SpotlightProps) {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Search or Ask');
  const { caret: global, theme, viewport } = useKgxUi();
  const retro = useRetroLook();
  const dark = theme.mode === 'dark';
  const shape = fieldStyle?.corners ?? corners(33, 'round');
  const noBorder = { width: 0, style: 'none', color: transparentColor } as const;
  const [value, setValue] = useControllable(controlled, defaultValue, onChange);
  const submit = () => {
    if (!input.disabled) onSubmit?.(value);
  };
  const content = typeof children === 'function' ? children({ value, setValue, submit }) : children;
  const hasContent = content != null && content !== false;
  const {
    shown: showPanel,
    progress: panelMorph,
    profile: panelProfile,
  } = useThemedPresence(hasContent, viewport.reducedMotion);
  const lastContentRef = React.useRef<React.ReactNode>(content);
  if (hasContent) lastContentRef.current = content;
  const shownContent = hasContent ? content : lastContentRef.current;
  const panelBlur =
    !viewport.reducedMotion && panelProfile?.mode !== 'instant' && panelMorph < 0.995
      ? Number(((1 - panelMorph) * 6).toFixed(2))
      : undefined;
  const panelMotionStyle: UiStyleSpec = {
    opacity: panelProfile?.mode === 'instant' ? 1 : panelMorph,
    transform: {
      ...themedEntranceTransform(panelMorph, panelProfile, 0.95),
      ...(!panelProfile ? { translateY: Number(((1 - panelMorph) * -8).toFixed(2)) } : {}),
      originX: 0.5,
      originY: 0,
    },
    ...(panelBlur ? { blur: panelBlur } : {}),
  };
  // The accent is what every caret has; only another colour is a choice.
  const accented =
    typeof global?.color === 'object' &&
    global.color.kind === 'token' &&
    global.color.name === 'accent';
  const customColor =
    (global?.color !== undefined && !accented) ||
    global?.glowColor !== undefined ||
    (global?.variant !== undefined && global.variant !== 'plain');

  if (retro) {
    const isClassic = retro.kind === 'classic';
    const isMetro = retro.kind === 'metro';
    const isAero = retro.kind === 'aero';
    const isAcryl = retro.kind === 'acryl';
    const isFluent = retro.kind === 'fluent';
    const searchInput = (
      <TextInput
        {...input}
        value={value}
        placeholder={placeholder}
        ariaLabel={ariaLabel ?? placeholder}
        role="searchbox"
        autoComplete="off"
        spellCheck={false}
        caret={caret}
        onChange={setValue}
        onSubmit={submit}
        onKeyDown={(event) => {
          input.onKeyDown?.(event);
          if (event.key === 'Escape' && onDismiss) {
            event.preventDefault();
            event.stopPropagation();
            onDismiss();
          }
        }}
        style={{
          layout: {
            flexGrow: 1,
            flexShrink: 1,
            minWidth: px(0),
            height: pct(100),
            padding: insets(0),
          },
          material: new SolidMaterial(transparentColor),
          border: noBorder,
          typography: {
            size: isMetro ? 15 : isFluent || isAcryl ? 14 : 13,
            color: colorToken('textPrimary'),
          },
        }}
      />
    );
    return (
      <Box
        className={className}
        dataKind="spotlight"
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: 'column',
              gap: px(isClassic ? 2 : 6),
              width: pct(100),
              maxWidth: px(420),
              minWidth: px(0),
            },
          },
          style,
        )}
      >
        <Box
          dataKind="spotlight-field"
          style={composeStyles(
            {
              layout: { display: 'flex', direction: 'column', overflow: 'hidden' },
              ...(isClassic || retro.kind === 'luna' || isAero || isFluent || isAcryl
                ? retro.panelSurface
                : {
                    material: new SolidMaterial(colorToken('surface')),
                    corners: corners(0),
                    border: { width: 2, style: 'solid', color: colorToken('accent') },
                  }),
              opacity: input.disabled ? 0.55 : 1,
            },
            fieldStyle,
          )}
        >
          {(isClassic || retro.kind === 'luna') && (
            <Row
              align="center"
              gapPx={6}
              style={{
                layout: { height: px(isClassic ? 20 : 24), padding: insets(0, 6) },
                ...retro.headerBar,
              }}
            >
              <KgxIcon name="search" size={12} color={retro.headerTextColor} />
              <Text
                size={isClassic ? 11 : 12}
                weight={700}
                style={{ typography: { color: retro.headerTextColor } }}
              >
                {ariaLabel ?? t('Search')}
              </Text>
            </Row>
          )}
          <Row
            align="center"
            gapPx={8}
            style={{
              layout: {
                height: px(isMetro ? 42 : isAcryl ? 40 : isFluent ? 38 : isAero ? 36 : 30),
                padding: isMetro ? insets(0, 0, 0, 12) : insets(0, 10),
                margin: isClassic || isAero || isFluent || isAcryl ? insets(6) : insets(0),
              },
              ...(isClassic || retro.kind === 'luna' || isAero || isFluent || isAcryl
                ? retro.fieldSurface
                : {}),
            }}
          >
            {leading ??
              (!isMetro && <KgxIcon name="search" size={14} color={colorToken('textSecondary')} />)}
            {searchInput}
            {trailing !== undefined
              ? trailing
              : isMetro && (
                  <Pressable
                    ariaLabel={t('Submit search')}
                    onActivate={submit}
                    style={{
                      layout: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: px(42),
                        height: pct(100),
                        flexShrink: 0,
                      },
                      corners: corners(0),
                      material: new SolidMaterial(colorToken('accent')),
                    }}
                  >
                    <KgxIcon name="search" size={16} color={colorToken('accentForeground')} />
                  </Pressable>
                )}
          </Row>
        </Box>
        {showPanel &&
          (panel === 'custom' ? (
            hasContent ? (
              content
            ) : null
          ) : (
            <Box
              dataKind="spotlight-panel"
              dataAttrs={hasContent ? undefined : { 'data-closing': 'true' }}
              style={composeStyles(
                {
                  layout: { padding: insets(isClassic ? 4 : 6) },
                  ...retro.menuSurface,
                },
                panelMotionStyle,
                panelStyle,
              )}
            >
              {shownContent}
            </Box>
          ))}
      </Box>
    );
  }

  const voice = onVoice && (
    <Pressable
      ariaLabel={t('Voice search')}
      onActivate={onVoice}
      disabled={input.disabled}
      style={{
        layout: {
          width: px(32),
          height: px(32),
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(0),
        },
        corners: corners(16),
        material: new SolidMaterial(transparentColor),
        typography: { color: colorToken('textMuted') },
        states: { hover: { material: new SolidMaterial(colorToken('glassWithin')) } },
      }}
    >
      <KgxIcon name="mic" size={19} />
    </Pressable>
  );
  return (
    <Box
      className={className}
      dataKind="spotlight"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(8),
            width: pct(100),
            maxWidth: px(400),
            minWidth: px(0),
          },
        },
        style,
      )}
    >
      <Glass
        radiusPx={33}
        paddingPx={0}
        dataKind="spotlight-field"
        style={composeStyles(
          {
            layout: {
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              height: px(66),
              padding: insets(0, 20, 0, 28),
            },
            corners: shape,
            border: noBorder,
            opacity: input.disabled ? 0.5 : 1,
          },
          fieldStyle,
        )}
      >
        <Box
          ariaHidden
          dataKind="spotlight-shade"
          style={{
            layout: { position: 'absolute', inset: insets(0), zIndex: -1 },
            corners: shape,
            material: new GradientMaterial(
              [
                { offset: 0, color: rgba(0, 0, 0, dark ? 0.94 : 0.16) },
                { offset: 1, color: transparentColor },
              ],
              180,
            ),
            pointerEvents: 'none',
          }}
        />
        {leading}
        <TextInput
          {...input}
          value={value}
          placeholder={placeholder}
          ariaLabel={ariaLabel ?? placeholder}
          role="searchbox"
          autoComplete="off"
          spellCheck={false}
          caret={{ ...(!customColor ? { variant: 'prismatic' } : {}), ...caret }}
          onChange={setValue}
          onSubmit={submit}
          onKeyDown={(event) => {
            input.onKeyDown?.(event);
            if (event.key === 'Escape' && onDismiss) {
              event.preventDefault();
              event.stopPropagation();
              onDismiss();
            }
          }}
          style={{
            layout: {
              flexGrow: 1,
              flexShrink: 1,
              minWidth: px(0),
              height: pct(100),
              padding: insets(0),
            },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: { size: 17, color: colorToken('textPrimary') },
          }}
        />
        {trailing === undefined ? voice : trailing}
      </Glass>
      {showPanel &&
        (panel === 'custom' ? (
          hasContent ? (
            content
          ) : null
        ) : (
          <Glass
            radiusPx={28}
            paddingPx={10}
            dataKind="spotlight-panel"
            dataAttrs={hasContent ? undefined : { 'data-closing': 'true' }}
            style={composeStyles({ border: noBorder }, panelMotionStyle, panelStyle)}
          >
            {shownContent}
          </Glass>
        ))}
    </Box>
  );
}
