import type { INodePropertyOptions } from 'n8n-workflow';
import type { SwaggerDoc } from './types';
import { startCase } from './resources';

// Named workflow actions for an entity are POST /{Entity}/{ActionName} paths.
// The `{actionName}` catch-all path is excluded.
export function extractActions(doc: SwaggerDoc, entity: string): INodePropertyOptions[] {
  const prefix = `/${entity}/`;
  const actions: INodePropertyOptions[] = [];
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!path.startsWith(prefix) || !item.post) continue;
    const segment = path.slice(prefix.length);
    if (segment.includes('/') || segment.startsWith('{') || segment.startsWith('$')) continue;
    actions.push({ name: startCase(segment), value: segment });
  }
  return actions.sort((a, b) => a.name.localeCompare(b.name));
}
