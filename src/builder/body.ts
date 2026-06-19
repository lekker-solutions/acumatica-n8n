import type { EntityField } from './schema';

type Mapped = Record<string, unknown>;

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

export function assembleEntityBody(fields: EntityField[], mapped: Mapped): Record<string, unknown> {
  return buildEntity(fields, mapped);
}

export function assembleActionBody(
  fields: EntityField[],
  mapped: Mapped,
  parameters: Mapped,
): Record<string, unknown> {
  return { entity: buildEntity(fields, mapped), parameters: parameters ?? {} };
}
