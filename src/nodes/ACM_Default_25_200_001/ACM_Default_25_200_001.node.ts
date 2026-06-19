import { INodeType, INodeTypeDescription } from 'n8n-workflow';
import { makeDescription, makeMethods, makeExecute } from '../../builder';
import bundled from './swagger.json';

const fallback = () => bundled as any;

export class ACM_Default_25_200_001 implements INodeType {
  description: INodeTypeDescription = makeDescription({
    displayName: 'Acumatica API - Endpoint Default 25 200 001',
    name: 'acumaticaDefault25200001',
    description: 'Interact with Acumatica Endpoint Default/25.200.001',
    endpointName: 'Default',
    version: '25.200.001',
  });

  methods = makeMethods(fallback);
  execute = makeExecute(fallback);
}
