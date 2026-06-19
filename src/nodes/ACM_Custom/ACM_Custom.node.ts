import { INodeType, INodeTypeDescription } from 'n8n-workflow';
import { makeDescription, makeMethods, makeExecute } from '../../builder';

export class ACM_Custom implements INodeType {
  description: INodeTypeDescription = makeDescription({
    displayName: 'Acumatica API - Custom Endpoint',
    name: 'acumaticaCustom',
    description: 'Interact with a custom Acumatica endpoint (schema fetched from the instance)',
    customEndpoint: true,
  });

  methods = makeMethods({ fetch: true });
  execute = makeExecute({ fetch: true });
}
