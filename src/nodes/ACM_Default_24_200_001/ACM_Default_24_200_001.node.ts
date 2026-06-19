import { INodeType, INodeTypeDescription } from 'n8n-workflow';
import { makeDescription, makeMethods, makeExecute, buildCache, type SchemaCache } from '../../builder';

// Built at `npm run build` from the bundled swagger; falls back to building from the
// swagger on the fly when the cache is absent (e.g. `npm run dev`). No network, no
// 3MB swagger parse on the normal path.
let cached: SchemaCache | undefined;
const cache = (): SchemaCache => {
  if (!cached) {
    try {
      cached = require('./cache.json') as SchemaCache;
    } catch {
      cached = buildCache(require('./swagger.json'));
    }
  }
  return cached;
};

export class ACM_Default_24_200_001 implements INodeType {
  description: INodeTypeDescription = makeDescription({
    displayName: 'Acumatica API - Endpoint Default 24 200 001',
    name: 'acumaticaDefault24200001',
    description: 'Interact with Acumatica Endpoint Default/24.200.001',
    endpointName: 'Default',
    version: '24.200.001',
  });

  methods = makeMethods({ cache });
  execute = makeExecute({ cache });
}
