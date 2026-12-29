/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, type ColorValue } from '@kgx/ir';
import {
  Box,
  Button,
  Pressable,
  ScrollView,
  Slider,
  Text,
  TextInput,
  useKgxUi,
  WINDOW_HEADER_HEIGHT,
} from '@kgx/ui';
import type { ProgramWindow } from '../../host.js';
import { isSolid, type Answer } from '../formulas/lines.js';
import type { FormulaLine } from '../kept.js';
import { showNumber, type NumberStyle } from '../model/numbers.js';
import type { CalculatorSession } from '../session.js';
import { Rule } from './display.js';
import { Graph, type Drawn } from './graph.js';
import { Header } from './header.js';
import { SolidGraph } from './solid.js';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords, type Tell } from '../../../locale/phrase.js';

const LIST = 300;
const HUES: readonly ColorValue[] = [
  colorToken('accent'),
  colorToken('hueOrange'),
  colorToken('hueGreen'),
  colorToken('hueRose'),
  colorToken('hueTeal'),
  colorToken('hueYellow'),
];
const EXAMPLES = [
  'sin(x)',
  'y = ax² − 4',
  'x² + y² = 9',
  'z = sin(x) cos(y)',
  '2x + 3 = 7',
  '5 km in miles',
  '240 + 15%',
];
/** What is hard to find on a keyboard. */
const LETTERS = ['x', 'y', 'z', '²', '^', '√', 'π', '(', ')', '='];

/** What stands behind a line. */
export function sayAnswer(answer: Answer, style: NumberStyle, t: Tell): string {
  switch (answer.kind) {
    case 'number':
      return `${showNumber(answer.value, style)}${answer.sign === undefined ? '' : ` ${answer.sign}`}`;
    case 'roots': {
      const { name, roots } = answer;
      if (roots.length === 0) return t('no solution');
      const shown = roots.length > 4 ? roots.filter((root) => root >= 0).slice(0, 3) : roots;
      const all = shown.map((root) => showNumber(root, style)).join(', ');
      return `${name} = ${all}${shown.length < roots.length ? ', …' : ''}`;
    }
    case 'truth':
      return t(answer.yes ? 'true' : 'false');
    case 'problem':
      return phraseWords(answer.said, t);
    default:
      return '';
  }
}

function Line({
  session,
  line,
  answer,
  free,
  color,
  chosen,
  choose,
  first,
}: {
  readonly session: CalculatorSession;
  readonly line: FormulaLine;
  readonly answer: Answer;
  readonly free: readonly string[];
  /** Of its curve; undefined where it has none. */
  readonly color: ColorValue | undefined;
  readonly chosen: boolean;
  readonly choose: (id: number) => void;
  readonly first: boolean;
}) {
  const t = useTranslation();
  const { formulas } = session;
  const { id, text, hidden } = line;
  const said = sayAnswer(answer, session.state, t);
  const problem = answer.kind === 'problem';
  const input = React.useRef<unknown>(null);
  // The keyboard follows the line that is chosen: a new one, or the one above a line that is gone.
  React.useEffect(() => {
    const { current } = input;
    if (!chosen || typeof current !== 'object' || current === null) return;
    if ('focus' in current && typeof current.focus === 'function') current.focus();
  }, [chosen]);
  const step = (by: 1 | -1): boolean => {
    const { lines } = formulas;
    const next = lines[lines.findIndex((one) => one.id === id) + by];
    if (next) choose(next.id);
    return next !== undefined;
  };
  return (
    <Box style={{ layout: { display: 'flex', direction: 'column', padding: insets(0, 12) } }}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            minHeight: px(40),
          },
        }}
      >
        <Pressable
          ariaLabel={hidden ? t('Show the Curve') : t('Hide the Curve')}
          disabled={!color}
          tabIndex={color ? 0 : -1}
          onActivate={() => formulas.hide(id)}
          style={{
            layout: { width: px(12), height: px(12), padding: insets(0), flexShrink: 0 },
            corners: corners(6, 'round'),
            material: new SolidMaterial(color && !hidden ? color : rgba(0, 0, 0, 0)),
            border: {
              width: 1.5,
              style: 'solid',
              color: color ?? rgba(0, 0, 0, 0),
            },
          }}
        />
        <Box style={{ layout: { flexGrow: 1, width: px(0), minWidth: px(60) } }}>
          <TextInput
            inputRef={input}
            ariaLabel={t('Formula')}
            value={text}
            placeholder={first ? t('Write a formula') : ''}
            autoFocus={chosen}
            spellCheck={false}
            autoComplete="off"
            maxLength={300}
            onChange={(next) => formulas.write(id, next)}
            onFocus={() => choose(id)}
            onSubmit={() => choose(formulas.add(id))}
            onKeyDown={(event) => {
              const used =
                event.key === 'ArrowUp'
                  ? step(-1)
                  : event.key === 'ArrowDown'
                    ? step(1)
                    : event.key === 'Backspace' && text === '' && formulas.lines.length > 1;
              if (!used) return;
              if (event.key === 'Backspace') choose(formulas.remove(id));
              event.preventDefault();
            }}
            style={{
              layout: { height: px(30), padding: insets(0) },
              typography: { size: 15, color: colorToken('textPrimary') },
              material: new SolidMaterial(rgba(0, 0, 0, 0)),
              border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
            }}
          />
        </Box>
        {said !== '' && !problem && (
          <Pressable
            ariaLabel={t('Copy {text}', { text: said })}
            title={t('Copy')}
            onActivate={() => session.host.copy(said)}
            style={{
              layout: {
                padding: insets(3, 6),
                flexShrink: 0,
                maxWidth: px(170),
                overflow: 'hidden',
              },
              corners: corners(7),
              material: new SolidMaterial(rgba(0, 0, 0, 0)),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <Text
              size={15}
              weight={600}
              style={{ typography: { tabularNums: true, truncate: true } }}
            >
              {said}
            </Text>
          </Pressable>
        )}
      </Box>
      {problem &&
        text !== '' &&
        !(chosen && answer.said.text.startsWith('Something is missing')) && (
          <Box style={{ layout: { padding: insets(0, 0, 8, 20) } }}>
            <Text size={11.5} tone="secondary">
              {said}
            </Text>
          </Box>
        )}
      {free.map((name) => {
        const value = session.state.sliders[name] ?? 1;
        return (
          <Box
            key={name}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                height: px(32),
                padding: insets(0, 0, 6, 20),
              },
            }}
          >
            <Text
              size={13}
              tone="secondary"
              style={{ layout: { width: px(58) }, typography: { tabularNums: true } }}
            >
              {`${name} = ${showNumber(value, { places: 1, commas: false })}`}
            </Text>
            <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
              <Slider
                aria-label={name}
                size="sm"
                min={-10}
                max={10}
                step={0.1}
                value={value}
                onChange={(next) => formulas.slide(name, Number(next.toFixed(1)))}
              />
            </Box>
          </Box>
        );
      })}
      <Rule />
    </Box>
  );
}

/** Lines on the left, and their curves on the right. */
export function Formulas({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: CalculatorSession;
}) {
  const t = useTranslation();
  const { formulas } = session;
  const { lines, answers } = formulas;
  const { viewport } = useKgxUi();
  const through = window.backdrop !== undefined && !viewport.reducedTransparency;
  const [chosen, setChosen] = React.useState(lines.at(-1)?.id ?? 1);
  const empty = lines.every(({ text }) => text.trim() === '');
  const width = Math.max(120, window.width - LIST);
  const size = React.useMemo(() => ({ width, height: window.height }), [width, window.height]);
  const colors = new Map(
    lines
      .filter((_, index) => answers[index]?.answer.kind === 'curve')
      .map(({ id }, index) => [id, HUES[index % HUES.length] ?? colorToken('accent')]),
  );
  const all = lines.flatMap(({ id, hidden }, index): readonly Drawn[] => {
    const answer = answers[index]?.answer;
    const color = colors.get(id);
    return answer?.kind === 'curve' && color && !hidden ? [{ id, color, curve: answer.curve }] : [];
  });
  // There is one graph: the one of the line that is written, or the only one there is.
  const now = all.find(({ id }) => id === chosen);
  const solid = now ? isSolid(now.curve) : all.some(({ curve }) => isSolid(curve));
  const curves = all.filter(({ curve }) => isSolid(curve) === solid);
  const insert = (written: string): void => {
    const line = lines.find(({ id }) => id === chosen) ?? lines.at(-1);
    if (line) formulas.write(line.id, line.text + written);
  };
  return (
    <>
      <Box
        style={{
          layout: {
            width: px(LIST),
            flexShrink: 0,
            display: 'flex',
            direction: 'column',
            minHeight: px(0),
          },
          material: new SolidMaterial(
            through ? colorToken('surface', 0.45) : colorToken('surface'),
          ),
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { right: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Header window={window} session={session} lights mode={false} />
        <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), height: px(0) } }}>
          {lines.map((line, index) => (
            <Line
              key={line.id}
              session={session}
              line={line}
              answer={answers[index]?.answer ?? { kind: 'none' }}
              free={answers[index]?.free ?? []}
              color={colors.get(line.id)}
              chosen={line.id === chosen}
              choose={setChosen}
              first={index === 0}
            />
          ))}
          {empty && (
            <Box
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  wrap: 'wrap',
                  gap: px(6),
                  padding: insets(14, 12),
                },
              }}
            >
              {EXAMPLES.map((example) => (
                <Button
                  key={example}
                  size="sm"
                  onPress={() => {
                    const [line] = lines;
                    if (line) formulas.write(line.id, example);
                  }}
                >
                  {example}
                </Button>
              ))}
            </Box>
          )}
        </ScrollView>
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              justifyContent: 'between',
              padding: insets(8, 10),
              flexShrink: 0,
            },
          }}
        >
          {LETTERS.map((letter) => (
            <Pressable
              key={letter}
              ariaLabel={t('Insert {text}', { text: letter })}
              tabIndex={-1}
              onActivate={() => insert(letter)}
              style={{
                layout: {
                  width: px(28),
                  height: px(28),
                  padding: insets(0),
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(14, 'round'),
                material: new SolidMaterial(rgba(0, 0, 0, 0)),
                states: {
                  hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                },
              }}
            >
              <Text size={15} weight={500}>
                {letter}
              </Text>
            </Pressable>
          ))}
        </Box>
      </Box>
      <Box
        style={{
          layout: { position: 'relative', flexGrow: 1, width: px(0), minWidth: px(0) },
          material: new SolidMaterial(
            through ? colorToken('surface', 0.58) : colorToken('surface'),
          ),
        }}
      >
        {solid ? (
          <SolidGraph curves={curves} size={size} />
        ) : (
          <Graph curves={curves} chosen={chosen} size={size} />
        )}
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(0), top: px(0) },
              height: px(WINDOW_HEADER_HEIGHT),
            },
            pointerEvents: 'auto',
          }}
        >
          <Header window={window} session={session} lights={false} />
        </Box>
      </Box>
    </>
  );
}
