import { INodeType, INodeTypeDescription } from 'n8n-workflow';
import { makeDescription, makeMethods, makeExecute } from '../../builder';
import bundled from './swagger.json';

const fallback = () => bundled as any;

export class ACM_Default_24_200_001 implements INodeType {
  description: INodeTypeDescription = makeDescription({
    displayName: 'Acumatica API - Endpoint Default 24 200 001',
    name: 'acumaticaDefault24200001',
    description: 'Interact with Acumatica Endpoint Default/24.200.001',
    endpointName: 'Default',
    version: '24.200.001',
  });

  methods = makeMethods(fallback);
  execute = makeExecute(fallback);
}
