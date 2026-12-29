/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../elements.js';
import { Slider } from '../form/slider.js';
import { useSay } from '../provider/language.js';

export interface ScriptSample {
  readonly id: string;
  readonly label: string;
  readonly text: string;
  readonly rtl?: boolean;
}

export const SCRIPT_SAMPLES: readonly ScriptSample[] = [
  {
    id: 'Latin',
    label: 'Latin',
    text: 'The quick brown fox jumps over the lazy dog. 0123456789',
  },
  {
    id: 'Cyrillic',
    label: 'Кириллица',
    text: 'Съешь ещё этих мягких французских булок, да выпей чаю. Їжачок і ґанок.',
  },
  {
    id: 'Greek',
    label: 'Ελληνικά',
    text: 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία. 0123456789',
  },
  {
    id: 'Arabic',
    label: 'العربية',
    text: 'أبجد هوز حطي كلمن سعفص قرشت — تصميم واجهات نظيفة',
    rtl: true,
  },
  {
    id: 'Hebrew',
    label: 'עברית',
    text: 'דג סקרן שט בים מאוכזב ולפתע מצא חברה. 0123456789',
    rtl: true,
  },
  {
    id: 'Devanagari',
    label: 'हिन्दी',
    text: 'नमस्ते संसार — स्वच्छ और सुंदर टाइपोग्राफी ०१२३४५६७८९',
  },
  {
    id: 'Thai',
    label: 'ไทย',
    text: 'เป็นมนุษย์สุดประเสริฐเลิศคุณค่า กว่าบรรดาฝูงสัตว์เดรัจฉาน',
  },
  {
    id: 'Armenian',
    label: 'Հայերեն',
    text: 'Բարև աշխարհ — ժամանակակից հայերեն տպագրություն',
  },
  {
    id: 'Georgian',
    label: 'ქართული',
    text: 'გამარჯობა სამყარო — თანამედროვე ქართული ტიპოგრაფიკა',
  },
  {
    id: 'Japanese',
    label: '日本語',
    text: 'いろはにほへと ちりぬるを — 美しい日本語タイポグラフィ',
  },
  {
    id: 'Korean',
    label: '한국어',
    text: '다람쥐 헌 쳇바퀴에 타고파 — 깔끔한 한글 타이포그래피',
  },
  {
    id: 'Chinese (Simplified)',
    label: '简体中文',
    text: '天地玄黄，宇宙洪荒 — 现代简洁的中文界面排版',
  },
  {
    id: 'Emoji',
    label: 'Emoji',
    text: '😀🥳🚀🌈🔥✨🦊🍣🏔️🎸🇺🇦🇨🇦🇯🇵',
  },
];

export interface FontSpecimenProps {
  readonly fontFamily: string;
  readonly fontSize?: number;
  readonly defaultFontSize?: number;
  readonly onFontSizeChange?: (size: number) => void;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly italic?: boolean;
  readonly text?: string;
  readonly defaultText?: string;
  readonly onTextChange?: (text: string) => void;
  readonly editable?: boolean;
  readonly showControls?: boolean;
  readonly style?: UiStyleSpec;
}

const WEIGHTS: readonly (400 | 500 | 600 | 700)[] = [400, 500, 600, 700];

/** Interactive live typographic specimen card rendered in any named font family. */
export function FontSpecimen({
  fontFamily,
  fontSize: controlledSize,
  defaultFontSize = 28,
  onFontSizeChange,
  weight: controlledWeight,
  italic: controlledItalic,
  text: controlledText,
  defaultText = SCRIPT_SAMPLES[0]?.text ?? 'Aa Bb Cc',
  onTextChange,
  editable = true,
  showControls = true,
  style,
}: FontSpecimenProps): React.ReactElement {
  const t = useSay();
  const [innerSize, setInnerSize] = React.useState(defaultFontSize);
  const [innerWeight, setInnerWeight] = React.useState<400 | 500 | 600 | 700>(400);
  const [innerItalic, setInnerItalic] = React.useState(false);
  const [innerText, setInnerText] = React.useState(defaultText);

  const size = controlledSize ?? innerSize;
  const weight = controlledWeight ?? innerWeight;
  const italic = controlledItalic ?? innerItalic;
  const text = controlledText ?? innerText;

  const setSize = (next: number): void => {
    if (controlledSize === undefined) setInnerSize(next);
    onFontSizeChange?.(next);
  };
  const setText = (next: string): void => {
    if (controlledText === undefined) setInnerText(next);
    onTextChange?.(next);
  };

  return (
    <Stack
      dataKind="font-specimen"
      gapPx={12}
      style={composeStyles(
        {
          layout: { padding: insets(16), width: pct(100) },
          corners: corners(16, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
        },
        style,
      )}
    >
      {showControls && (
        <Row align="center" justify="between" gapPx={12} wrap>
          <Row align="center" gapPx={4}>
            {WEIGHTS.map((w) => (
              <Pressable
                key={w}
                ariaLabel={t('Weight {weight}', { weight: w })}
                ariaPressed={weight === w}
                onActivate={() => setInnerWeight(w)}
                style={{
                  layout: { padding: insets(3, 8) },
                  corners: corners(7, 'round'),
                  material: new SolidMaterial(
                    weight === w ? colorToken('selectionHighlight') : colorToken('controlFill'),
                  ),
                }}
              >
                <Text size={11} weight={w} tone={weight === w ? 'accent' : 'secondary'}>
                  {w}
                </Text>
              </Pressable>
            ))}
            <Pressable
              ariaLabel={t('Italic')}
              ariaPressed={italic}
              onActivate={() => setInnerItalic((v) => !v)}
              style={{
                layout: { padding: insets(3, 9) },
                corners: corners(7, 'round'),
                material: new SolidMaterial(
                  italic ? colorToken('selectionHighlight') : colorToken('controlFill'),
                ),
              }}
            >
              <Text
                size={11}
                tone={italic ? 'accent' : 'secondary'}
                style={{ typography: { italic: true } }}
              >
                {t('Italic')}
              </Text>
            </Pressable>
          </Row>
          <Row align="center" gapPx={8} style={{ layout: { width: px(160) } }}>
            <Text size={11} tone="muted" mono>
              {t('{round}pt', { round: Math.round(size) })}
            </Text>
            <Box style={{ layout: { flexGrow: 1 } }}>
              <Slider
                aria-label={t('Specimen size')}
                min={12}
                max={72}
                step={1}
                value={size}
                onChange={setSize}
              />
            </Box>
          </Row>
        </Row>
      )}

      {editable ? (
        <TextInput
          ariaLabel={t('Type specimen in {fontFamily}', { fontFamily })}
          value={text}
          onChange={setText}
          style={{
            layout: {
              width: pct(100),
              minHeight: px(Math.max(48, size * 1.6)),
              padding: insets(4, 0),
            },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: {
              fontFamilyName: fontFamily,
              size,
              weight,
              italic,
              lineHeight: 1.35,
              color: colorToken('textPrimary'),
            },
          }}
        />
      ) : (
        <Text
          fontFamilyName={fontFamily}
          size={size}
          weight={weight}
          style={{ typography: { italic, lineHeight: 1.35 } }}
        >
          {text}
        </Text>
      )}
    </Stack>
  );
}

export interface FontWaterfallProps {
  readonly fontFamily: string;
  readonly text?: string;
  readonly sizes?: readonly number[];
  readonly weight?: 400 | 500 | 600 | 700;
  readonly italic?: boolean;
  readonly style?: UiStyleSpec;
}

const DEFAULT_WATERFALL_SIZES = [12, 14, 18, 24, 34, 48] as const;

/** Typographic size waterfall previewing legibility from caption size to display scale. */
export function FontWaterfall({
  fontFamily,
  text = 'Sphinx of black quartz, judge my vow. Съешь ещё мягких булок.',
  sizes = DEFAULT_WATERFALL_SIZES,
  weight = 400,
  italic = false,
  style,
}: FontWaterfallProps): React.ReactElement {
  const t = useSay();
  return (
    <Stack dataKind="font-waterfall" gapPx={10} style={style}>
      {sizes.map((pt) => (
        <Row
          key={pt}
          align="center"
          gapPx={14}
          style={{
            layout: { padding: insets(0, 0, 8, 0), width: pct(100) },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 0.5, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Text size={11} tone="muted" mono style={{ layout: { width: px(36), flexShrink: 0 } }}>
            {t('{pt}pt', { pt })}
          </Text>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0), overflow: 'hidden' } }}>
            <Text
              fontFamilyName={fontFamily}
              size={pt}
              weight={weight}
              style={{ typography: { italic, lineHeight: 1.25, truncate: true } }}
            >
              {text}
            </Text>
          </Box>
        </Row>
      ))}
    </Stack>
  );
}
