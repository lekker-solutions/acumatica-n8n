import type { INodePropertyOptions } from 'n8n-workflow';
import type { SwaggerDoc } from './types';
import { extractResources } from './resources';
import { extractActions } from './actions';
import { describeEntity, type EntityField } from './schema';

// Precomputed schema, generated at build time from a bundled swagger so the Default
// nodes need neither a network fetch nor a 3MB parse at runtime.
export interface SchemaCache {
  resources: INodePropertyOptions[];
  actions: Record<string, INodePropertyOptions[]>;
  fields: Record<string, EntityField[]>;
}

export function buildCache(doc: SwaggerDoc): SchemaCache {
  const resources = extractResources(doc);
  const actions: Record<string, INodePropertyOptions[]> = {};
  const fields: Record<string, EntityField[]> = {};
  for (const { value } of resources) {
    const entity = value as string;
    actions[entity] = extractActions(doc, entity);
    fields[entity] = describeEntity(doc, entity);
  }
  return { resources, actions, fields };
}
