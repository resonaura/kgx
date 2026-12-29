/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../../elements.js';
import { KgxCode } from '../../feedback.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { SemanticIconName } from '../../icons/types.js';
import { ProgressBar } from '../../feedback/progress.js';
import { KgxSpinner } from '../../spinner.js';
import { Button } from '../../kit/button.js';
import { Chip, type ChipColor } from '../../display/badge-chip.js';
import { useSay } from '../../provider/language.js';

function borderBox(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('border') };
}

export type AgentStepStatus = 'pending' | 'running' | 'completed' | 'error' | 'skipped';

export interface AgentProgressStep {
  readonly id: string;
  readonly label: string;
  readonly status: AgentStepStatus;
  readonly detail?: string;
  readonly durationMs?: number;
}

const STEP_ICON: Readonly<Record<AgentStepStatus, SemanticIconName>> = {
  pending: 'circle',
  running: 'loader',
  completed: 'success',
  error: 'danger',
  skipped: 'minus',
};

const STEP_TONE: Record<AgentStepStatus, ChipColor> = {
  pending: 'default',
  running: 'accent',
  completed: 'success',
  error: 'danger',
  skipped: 'warning',
};

function AgentProgressRoot({
  title: ownTitle,
  steps = [],
  status = 'running',
  elapsedMs,
  className,
  style,
  children,
}: {
  readonly title?: string;
  readonly steps?: readonly AgentProgressStep[];
  readonly status?: AgentStepStatus;
  readonly elapsedMs?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const title = ownTitle ?? t('Agent progress');
  const doneCount = steps.filter((s) => s.status === 'completed').length;
  const pctValue =
    steps.length > 0
      ? Math.round((doneCount / steps.length) * 100)
      : status === 'completed'
        ? 100
        : 0;

  return (
    <Box
      className={className}
      dataKind="agent-progress"
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            padding: insets(12),
            display: 'flex',
            direction: 'column',
            gap: px(10),
          },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(12),
          border: borderBox(),
        },
        style,
      )}
    >
      {children ?? (
        <>
          <AgentProgressHeader title={title} status={status} elapsedMs={elapsedMs} />
          <ProgressBar
            value={pctValue}
            size="sm"
            color={status === 'error' ? 'danger' : 'accent'}
          />
          <Stack gapPx={6}>
            {steps.map((step) => (
              <AgentProgressStepItem key={step.id} {...step} />
            ))}
          </Stack>
        </>
      )}
    </Box>
  );
}

function AgentProgressHeader({
  title,
  status = 'running',
  elapsedMs,
}: {
  readonly title: string;
  readonly status?: AgentStepStatus;
  readonly elapsedMs?: number;
}): React.ReactElement {
  const t = useSay();
  return (
    <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
      <Row gapPx={8} align="center">
        {status === 'running' && <KgxSpinner size={14} label={t('Running')} />}
        <Text size={13.5} weight={600}>
          {title}
        </Text>
      </Row>
      <Row gapPx={6} align="center">
        {elapsedMs !== undefined && (
          <Text size={11.5} tone="muted">{`${(elapsedMs / 1000).toFixed(1)}s`}</Text>
        )}
        <Chip size="sm" color={STEP_TONE[status]} variant="soft">
          {status}
        </Chip>
      </Row>
    </Row>
  );
}

function AgentProgressStepItem({
  label,
  status,
  detail,
  durationMs,
}: {
  readonly id?: string;
  readonly label: string;
  readonly status: AgentStepStatus;
  readonly detail?: string;
  readonly durationMs?: number;
}): React.ReactElement {
  return (
    <Row justify="between" align="start" style={{ layout: { width: pct(100) } }}>
      <Row gapPx={8} align="center">
        <Box
          style={{
            typography: {
              color: colorToken(
                status === 'error' ? 'critical' : status === 'completed' ? 'success' : 'accent',
              ),
            },
          }}
        >
          <KgxIcon name={STEP_ICON[status]} size={15} />
        </Box>
        <Stack gapPx={2}>
          <Text size={13} weight={status === 'running' ? 600 : 400}>
            {label}
          </Text>
          {detail && (
            <Text size={11.5} tone="muted">
              {detail}
            </Text>
          )}
        </Stack>
      </Row>
      {durationMs !== undefined && <Text size={11} tone="muted">{`${durationMs}ms`}</Text>}
    </Row>
  );
}

export const AgentProgress = Object.assign(AgentProgressRoot, {
  Header: AgentProgressHeader,
  Step: AgentProgressStepItem,
  Footer: Row,
});

export type ApprovalRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

const RISK_COLOR: Record<ApprovalRiskLevel, ChipColor> = {
  low: 'success',
  medium: 'warning',
  high: 'danger',
  critical: 'danger',
};

const ApprovalCardContext = React.createContext<{
  readonly status: ApprovalStatus;
  readonly approve: () => void;
  readonly reject: () => void;
}>({ status: 'pending', approve: () => {}, reject: () => {} });

function ApprovalCardRoot({
  title: ownTitle,
  description,
  toolName,
  command,
  riskLevel = 'medium',
  status: controlledStatus,
  defaultStatus = 'pending',
  onApprove,
  onReject,
  onStatusChange,
  className,
  style,
  children,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly toolName?: string;
  readonly command?: string;
  readonly riskLevel?: ApprovalRiskLevel;
  readonly status?: ApprovalStatus;
  readonly defaultStatus?: ApprovalStatus;
  readonly onApprove?: () => void;
  readonly onReject?: () => void;
  readonly onStatusChange?: (status: ApprovalStatus) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const title = ownTitle ?? t('Action approval required');
  const [internal, setInternal] = React.useState<ApprovalStatus>(defaultStatus);
  const status = controlledStatus ?? internal;

  const approve = React.useCallback(() => {
    if (controlledStatus === undefined) setInternal('approved');
    onStatusChange?.('approved');
    onApprove?.();
  }, [controlledStatus, onStatusChange, onApprove]);

  const reject = React.useCallback(() => {
    if (controlledStatus === undefined) setInternal('rejected');
    onStatusChange?.('rejected');
    onReject?.();
  }, [controlledStatus, onStatusChange, onReject]);

  return (
    <ApprovalCardContext.Provider value={{ status, approve, reject }}>
      <Box
        className={className}
        dataKind="approval-card"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(14),
              display: 'flex',
              direction: 'column',
              gap: px(10),
            },
            material: new SolidMaterial(colorToken('surface')),
            corners: corners(12),
            border: borderBox(),
          },
          style,
        )}
      >
        {children ?? (
          <>
            <ApprovalCardHeader
              title={title}
              toolName={toolName}
              riskLevel={riskLevel}
              status={status}
            />
            {description && (
              <Text size={13} tone="secondary">
                {description}
              </Text>
            )}
            {command && <ApprovalCardCommand>{command}</ApprovalCardCommand>}
            {status === 'pending' && (
              <ApprovalCardFooter>
                <ApprovalCardRejectButton />
                <ApprovalCardApproveButton />
              </ApprovalCardFooter>
            )}
          </>
        )}
      </Box>
    </ApprovalCardContext.Provider>
  );
}

function ApprovalCardHeader({
  title,
  toolName,
  riskLevel = 'medium',
  status = 'pending',
}: {
  readonly title: string;
  readonly toolName?: string;
  readonly riskLevel?: ApprovalRiskLevel;
  readonly status?: ApprovalStatus;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
      <Row gapPx={8} align="center">
        <Box
          style={{
            layout: { flexShrink: 0 },
            typography: { color: colorToken(riskLevel === 'low' ? 'accent' : 'warning') },
          }}
        >
          <KgxIcon name="shield-alert" size={16} />
        </Box>
        <Text size={14} weight={600}>
          {title}
        </Text>
        {toolName && (
          <Chip size="sm" variant="soft">
            {toolName}
          </Chip>
        )}
      </Row>
      <Row gapPx={6} align="center">
        <Chip size="sm" color={RISK_COLOR[riskLevel]} variant="soft">
          {riskLevel}
        </Chip>
        {status !== 'pending' && (
          <Chip size="sm" color={status === 'approved' ? 'success' : 'danger'} variant="primary">
            {status}
          </Chip>
        )}
      </Row>
    </Row>
  );
}

function ApprovalCardCommand({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <KgxCode block>{children}</KgxCode>;
}

function ApprovalCardFooter({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row justify="end" gapPx={8} style={{ layout: { width: pct(100) } }}>
      {children}
    </Row>
  );
}

function ApprovalCardApproveButton({
  label: ownLabel,
}: {
  readonly label?: string;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Approve');
  const { approve } = React.useContext(ApprovalCardContext);
  return (
    <Button size="sm" variant="primary" onPress={approve}>
      {label}
    </Button>
  );
}

function ApprovalCardRejectButton({
  label: ownLabel,
}: {
  readonly label?: string;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Deny');
  const { reject } = React.useContext(ApprovalCardContext);
  return (
    <Button size="sm" variant="danger-soft" onPress={reject}>
      {label}
    </Button>
  );
}

export const ApprovalCard = Object.assign(ApprovalCardRoot, {
  Header: ApprovalCardHeader,
  Content: Stack,
  Command: ApprovalCardCommand,
  Footer: ApprovalCardFooter,
  ApproveButton: ApprovalCardApproveButton,
  RejectButton: ApprovalCardRejectButton,
});
