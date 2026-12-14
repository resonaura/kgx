/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  pct,
  px,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { stepperContract } from '@kgx/contracts';
import { useSkin } from '../../../design/skin.js';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { Box, Pressable, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { useControllable } from '../../kit/controllable.js';
import { KgxStepper, type StepperProps as KitStepperProps } from '../../kit/stepper.js';

export { Segment, SegmentItem, SegmentSeparator, type SegmentProps } from './segment.js';

export type StepStatus = 'completed' | 'active' | 'pending' | 'error';

export interface StepperStepState {
  readonly index: number;
  readonly status: StepStatus;
  readonly isLast: boolean;
  readonly select: () => void;
}

interface StepperCompoundCtx {
  readonly currentStep: number;
  readonly setStep: (step: number) => void;
  readonly orientation: 'horizontal' | 'vertical';
  readonly size: ControlSize;
  readonly totalSteps: number;
}

const StepperCompoundContext = React.createContext<StepperCompoundCtx | null>(null);
const StepperStepContext = React.createContext<StepperStepState | null>(null);

export function useStepperStep(): StepperStepState | null {
  return React.useContext(StepperStepContext);
}

export interface CompoundStepperProps extends Partial<KitStepperProps> {
  readonly orientation?: 'horizontal' | 'vertical';
  readonly currentStep?: number;
  readonly defaultStep?: number;
  readonly onStepChange?: (step: number) => void;
  readonly children?: React.ReactNode;
}

function StepperRoot(props: CompoundStepperProps): React.ReactElement {
  if (
    props.children === undefined &&
    (props.value !== undefined ||
      props.defaultValue !== undefined ||
      props.onChange !== undefined ||
      props.onValueChange !== undefined)
  ) {
    return <KgxStepper {...(props as KitStepperProps)} />;
  }
  const {
    id,
    orientation = 'horizontal',
    size = 'md',
    currentStep: controlledStep,
    defaultStep = 0,
    onStepChange,
    className,
    style,
    children,
  } = props;
  const [currentStep, setStep] = useControllable(controlledStep, defaultStep, onStepChange);
  const nodes = React.Children.toArray(children);
  const stepCount = nodes.filter((n) => React.isValidElement(n) && n.type === StepperStep).length;
  let stepIdx = 0;

  return (
    <StepperCompoundContext.Provider
      value={{ currentStep, setStep, orientation, size, totalSteps: stepCount }}
    >
      <Box
        id={id}
        role="list"
        className={className}
        dataKind="stepper"
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: orientation === 'vertical' ? 'column' : 'row',
              alignItems: orientation === 'vertical' ? 'stretch' : 'start',
              gap: px(orientation === 'vertical' ? 8 : 12),
              width: pct(100),
            },
          },
          style,
        )}
      >
        {nodes.map((child, rawIdx) => {
          if (!React.isValidElement(child) || child.type !== StepperStep) return child;
          const index = stepIdx++;
          const isLast = index === stepCount - 1;
          const status: StepStatus =
            (child.props as { readonly status?: StepStatus }).status ??
            (index < currentStep ? 'completed' : index === currentStep ? 'active' : 'pending');
          return (
            <StepperStepContext.Provider
              key={child.key ?? rawIdx}
              value={{ index, status, isLast, select: () => setStep(index) }}
            >
              {child}
            </StepperStepContext.Provider>
          );
        })}
      </Box>
    </StepperCompoundContext.Provider>
  );
}

export function StepperStep({
  className,
  style,
  children,
}: {
  readonly status?: StepStatus;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: StepperStepState) => React.ReactNode);
}): React.ReactElement {
  const stepper = React.useContext(StepperCompoundContext);
  const step = React.useContext(StepperStepContext);
  const vertical = stepper?.orientation === 'vertical';
  const content: React.ReactNode =
    typeof children === 'function' && step ? children(step) : (children as React.ReactNode);
  return (
    <Box
      role="listitem"
      className={className}
      dataKind="stepper-step"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: vertical ? 'row' : 'column',
            alignItems: vertical ? 'start' : 'center',
            gap: px(8),
            flexGrow: vertical ? 0 : 1,
          },
        },
        style,
      )}
    >
      {content}
    </Box>
  );
}

export function StepperIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const stepper = React.useContext(StepperCompoundContext);
  const step = React.useContext(StepperStepContext);
  const skin = useSkin(stepperContract.name);
  const dim = stepper?.size === 'lg' ? 32 : stepper?.size === 'sm' ? 22 : 26;
  const completed = step?.status === 'completed';
  const active = step?.status === 'active';
  const error = step?.status === 'error';

  return (
    <Pressable
      className={className}
      dataKind="stepper-indicator"
      onActivate={() => step?.select()}
      style={composeStyles(
        skin.style('button', {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(dim),
            height: px(dim),
            flexShrink: 0,
          },
          material: new SolidMaterial(
            error
              ? colorToken('critical')
              : completed || active
                ? colorToken('accent')
                : colorToken('surfaceSecondary'),
          ),
          corners: corners(999, 'round'),
          border: {
            width: completed || active || error ? 0 : 1,
            style: completed || active || error ? 'none' : 'solid',
            color: colorToken('border'),
          },
          cursor: 'pointer',
        }),
        style,
      )}
    >
      {children ??
        (completed ? (
          <KgxIcon name="check" size={13} strokeWidth={2.1} />
        ) : (
          <Text
            mono
            size={12}
            weight={600}
            style={{
              typography: {
                color:
                  active || error ? colorToken('accentForeground') : colorToken('textSecondary'),
              },
            }}
          >
            {(step?.index ?? 0) + 1}
          </Text>
        ))}
    </Pressable>
  );
}

export function StepperContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={2} className={className} dataKind="stepper-content" style={style}>
      {children}
    </Stack>
  );
}

export function StepperTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const step = React.useContext(StepperStepContext);
  return (
    <Text
      size={13.5}
      weight={600}
      tone={step?.status === 'error' ? 'critical' : 'primary'}
      className={className}
      style={style}
    >
      {children}
    </Text>
  );
}

export function StepperDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export function StepperIcon({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box ariaHidden className={className} style={style}>
      {children}
    </Box>
  );
}

export function StepperSeparator({
  className,
  style,
}: {
  readonly progress?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement | null {
  const stepper = React.useContext(StepperCompoundContext);
  const step = React.useContext(StepperStepContext);
  if (step?.isLast) return null;
  const vertical = stepper?.orientation === 'vertical';
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="stepper-separator"
      style={composeStyles(
        {
          layout: vertical
            ? { width: px(2), height: px(20) }
            : { height: px(2), flexGrow: 1, minWidth: px(16) },
          material: new SolidMaterial(
            step?.status === 'completed' ? colorToken('accent') : colorToken('border'),
          ),
          corners: corners(2),
        },
        style,
      )}
    />
  );
}

export const Stepper = Object.assign(StepperRoot, {
  Step: StepperStep,
  Indicator: StepperIndicator,
  Content: StepperContent,
  Title: StepperTitle,
  Description: StepperDescription,
  Icon: StepperIcon,
  Separator: StepperSeparator,
});
