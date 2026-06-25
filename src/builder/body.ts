import type { EntityField } from './schema';

type Mapped = Record<string, unknown>;

// One user-entered custom (non-contract) field: a data view, the field name, its Acumatica
// type token (e.g. CustomStringField), and the value.
export interface CustomEntry {
  view?: string;
  field?: string;
  type?: string;
  value?: unknown;
}

// Build the Acumatica entity object from mapped resourceMapper values:
// wrap business scalars as { value: x }, pass nested object/array JSON through,
// and leave plain scalars (e.g. id) untouched.
function buildEntity(fields: EntityField[], mapped: Mapped): Record<string, unknown> {
  const byName = new Map(fields.map((f) => [f.name, f]));
  const result: Record<string, unknown> = {};

  for (const [name, raw] of Object.entries(mapped)) {
    if (raw === undefined || raw === null || raw === '') continue;
    const field = byName.get(name);
    if (!field) {
      result[name] = raw;
      continue;
    }
    if (field.kind === 'object' || field.kind === 'array') {
      result[name] = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } else if (field.wrapped) {
      result[name] = { value: raw };
    } else {
      result[name] = raw;
    }
  }
  return result;
}

// Coerce a custom field's value to the JSON type its Acumatica type token implies — the UI
// collects every value as a string, but a CustomDecimalField/CustomBooleanField needs a real
// number/boolean in the JSON body.
function coerceCustomValue(type: string, value: unknown): unknown {
  if (typeof value !== 'string') return value;
  if (/bool/i.test(type)) return value.toLowerCase() === 'true';
  if (/int|long|short|byte/i.test(type)) return Number.parseInt(value, 10);
  if (/decimal|double|float|numeric/i.test(type)) return Number.parseFloat(value);
  return value; // string, date-time, GUID, note, etc.
}

// Acumatica's custom-field block: { <View>: { <Field>: { type, value } } }.
function buildCustom(entries: CustomEntry[]): Record<string, unknown> | undefined {
  const custom: Record<string, Record<string, unknown>> = {};
  for (const entry of entries) {
    const view = entry.view?.trim();
    const field = entry.field?.trim();
    if (!view || !field) continue;
    const type = entry.type?.trim() || 'CustomStringField';
    (custom[view] ??= {})[field] = { type, value: coerceCustomValue(type, entry.value) };
  }
  return Object.keys(custom).length ? custom : undefined;
}

export function assembleEntityBody(
  fields: EntityField[],
  mapped: Mapped,
  custom: CustomEntry[] = [],
): Record<string, unknown> {
  const entity = buildEntity(fields, mapped);
  const customBlock = buildCustom(custom);
  if (customBlock) entity.custom = customBlock;
  return entity;
}

export function assembleActionBody(
  fields: EntityField[],
  mapped: Mapped,
  parameters: Mapped,
  custom: CustomEntry[] = [],
): Record<string, unknown> {
  return { entity: assembleEntityBody(fields, mapped, custom), parameters: parameters ?? {} };
}
