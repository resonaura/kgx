import type { ColorValue } from '@kazumigx/ir';

/** Typed, serializable parameter schema for effects. Each field knows its default and bounds. */
export type ParamSpec =
  | {
      readonly type: 'number';
      readonly default: number;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly type: 'boolean'; readonly default: boolean }
  | { readonly type: 'enum'; readonly values: readonly string[]; readonly default: string }
  | { readonly type: 'color'; readonly default?: ColorValue }
  | {
      readonly type: 'colors';
      readonly maxLength: number;
      readonly default?: readonly ColorValue[];
    };

export type ParamSchema = Readonly<Record<string, ParamSpec>>;

type ParamValueOf<S extends ParamSpec> = S extends { type: 'number' }
  ? number
  : S extends { type: 'boolean' }
    ? boolean
    : S extends { type: 'enum'; values: readonly (infer V)[] }
      ? V
      : S extends { type: 'color' }
        ? ColorValue
        : readonly ColorValue[];

/** Parameter object accepted by an effect: every field optional, values typed by its spec. */
export type ParamValues<S extends ParamSchema> = { readonly [K in keyof S]?: ParamValueOf<S[K]> };

export const param = {
  number(defaultValue: number, bounds: { min?: number; max?: number } = {}) {
    return { type: 'number', default: defaultValue, ...bounds } as const;
  },
  boolean(defaultValue: boolean) {
    return { type: 'boolean', default: defaultValue } as const;
  },
  enum<const V extends readonly string[]>(values: V, defaultValue: V[number]) {
    return { type: 'enum', values, default: defaultValue } as const;
  },
  color(defaultValue?: ColorValue) {
    return { type: 'color', default: defaultValue } as const;
  },
  colors(maxLength: number, defaultValue?: readonly ColorValue[]) {
    return { type: 'colors', maxLength, default: defaultValue } as const;
  },
};

export interface ParamIssue {
  readonly param: string;
  readonly message: string;
}

function isColorValue(value: unknown): value is ColorValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === 'string'
  );
}

/** Validates untrusted parameter input against a schema. Unknown keys are reported, not dropped silently. */
export function validateParams(schema: ParamSchema, input: unknown): readonly ParamIssue[] {
  if (input === undefined) return [];
  if (typeof input !== 'object' || input === null)
    return [{ param: '*', message: 'parameters must be an object' }];
  const issues: ParamIssue[] = [];
  for (const [key, value] of Object.entries(input)) {
    const spec = schema[key];
    if (!spec) {
      issues.push({
        param: key,
        message: `unknown parameter (expected one of: ${Object.keys(schema).join(', ') || 'none'})`,
      });
      continue;
    }
    if (value === undefined) continue;
    switch (spec.type) {
      case 'number':
        if (typeof value !== 'number' || !Number.isFinite(value))
          issues.push({ param: key, message: 'expected a finite number' });
        else if (spec.min !== undefined && value < spec.min)
          issues.push({ param: key, message: `must be >= ${spec.min}` });
        else if (spec.max !== undefined && value > spec.max)
          issues.push({ param: key, message: `must be <= ${spec.max}` });
        break;
      case 'boolean':
        if (typeof value !== 'boolean') issues.push({ param: key, message: 'expected a boolean' });
        break;
      case 'enum':
        if (typeof value !== 'string' || !spec.values.includes(value))
          issues.push({ param: key, message: `expected one of: ${spec.values.join(', ')}` });
        break;
      case 'color':
        if (!isColorValue(value)) issues.push({ param: key, message: 'expected a ColorValue' });
        break;
      case 'colors':
        if (
          !Array.isArray(value) ||
          value.length > spec.maxLength ||
          !value.every((c) => c === undefined || isColorValue(c))
        ) {
          issues.push({
            param: key,
            message: `expected up to ${spec.maxLength} ColorValue entries`,
          });
        }
        break;
    }
  }
  return issues;
}
