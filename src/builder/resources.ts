import type { INodePropertyOptions } from 'n8n-workflow';
import type { SwaggerDoc } from './types';

// Title-case an Acumatica entity name: "SalesOrderDetail" -> "Sales Order Detail".
export function startCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim();
}

const ENTITY_RE = /^\/([A-Z][a-zA-Z0-9]+)(?:\/|$)/;

// Collect the distinct top-level entity names from the swagger paths.
export function extractResources(doc: SwaggerDoc): INodePropertyOptions[] {
  const entities = new Set<string>();
  for (const path of Object.keys(doc.paths)) {
    const match = path.match(ENTITY_RE);
    if (match && match[1] !== 'entity') {
      entities.add(match[1]);
    }
  }
  return Array.from(entities)
    .sort()
    .map((entity) => ({
      name: startCase(entity),
      value: entity,
      description: `Operations for ${startCase(entity)}`,
    }));
}
