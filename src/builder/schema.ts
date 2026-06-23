import type { FieldType, ResourceMapperField } from 'n8n-workflow';
import type { SchemaNode, SwaggerDoc } from './types';
import { startCase } from './resources';

// Entity-base meta fields that are response-only / not user input.
const SKIP_FIELDS = new Set(['rowNumber', 'custom', 'error', 'files', '_links']);

export type FieldKind = 'scalar' | 'object' | 'array';

export interface EntityField {
  name: string;
  n8nType: FieldType;
  kind: FieldKind;
  // Acumatica wraps business values as { value: x }; plain fields (e.g. id) are not wrapped.
  wrapped: boolean;
}

function refName(ref: string): string {
  return ref.split('/').pop() as string;
}

// Dereference $ref and merge allOf (Entity base + inline props) into a flat schema.
export function resolveSchema(doc: SwaggerDoc, node: SchemaNode | string): SchemaNode {
  const n: SchemaNode = typeof node === 'string' ? { $ref: `#/components/schemas/${node}` } : node;
  if (n.$ref) {
    return resolveSchema(doc, doc.components.schemas[refName(n.$ref)]);
  }
  if (n.allOf) {
    const merged: SchemaNode = { type: 'object', properties: {} };
    for (const sub of n.allOf) {
      Object.assign(merged.properties as object, resolveSchema(doc, sub).properties ?? {});
    }
    return merged;
  }
  return n;
}

// A value wrapper is an object whose only meaningful property is `value`.
function isValueWrapper(schema: SchemaNode): boolean {
  const props = schema.properties;
  return (
    !!props &&
    !!props.value &&
    Object.keys(props).every((k) => k === 'value' || k === 'error')
  );
}

function primitiveToN8n(node: SchemaNode): FieldType {
  if (node.type === 'boolean') return 'boolean';
  if (node.type === 'integer' || node.type === 'number') return 'number';
  if (node.type === 'string' && node.format === 'date-time') return 'dateTime';
  return 'string';
}

function classify(doc: SwaggerDoc, prop: SchemaNode): Omit<EntityField, 'name'> {
  if (prop.type === 'array') {
    return { n8nType: 'array', kind: 'array', wrapped: false };
  }
  if (prop.$ref) {
    const resolved = resolveSchema(doc, prop);
    if (isValueWrapper(resolved)) {
      return { n8nType: primitiveToN8n(resolved.properties!.value), kind: 'scalar', wrapped: true };
    }
    return { n8nType: 'object', kind: 'object', wrapped: false };
  }
  return { n8nType: primitiveToN8n(prop), kind: 'scalar', wrapped: false };
}

// The writable fields of an entity, classified for UI rendering and body assembly.
export function describeEntity(doc: SwaggerDoc, entity: string): EntityField[] {
  const schema = resolveSchema(doc, entity);
  const props = schema.properties ?? {};
  const fields: EntityField[] = [];
  for (const [name, node] of Object.entries(props)) {
    if (SKIP_FIELDS.has(name)) continue;
    fields.push({ name, ...classify(doc, node) });
  }
  return fields;
}

// resourceMapper columns: scalars get their primitive type; nested objects/arrays
// become JSON inputs (n8n cannot render nested expandable UI in a resourceMapper).
export function fieldsToColumns(fields: EntityField[]): ResourceMapperField[] {
  return fields.map((field) => ({
    id: field.name,
    displayName: startCase(field.name),
    required: false,
    defaultMatch: false,
    canBeUsedToMatch: true,
    display: true,
    type: field.n8nType,
  }));
}

export function expandColumns(doc: SwaggerDoc, entity: string): ResourceMapperField[] {
  return fieldsToColumns(describeEntity(doc, entity));
}
