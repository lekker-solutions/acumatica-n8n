import {
  NodeConnectionTypes,
  type IDataObject,
  type IExecuteFunctions,
  type IHttpRequestOptions,
  type ILoadOptionsFunctions,
  type INodeExecutionData,
  type INodeProperties,
  type INodeTypeDescription,
  type ResourceMapperFields,
} from 'n8n-workflow';

import type { INodePropertyOptions, ResourceMapperField } from 'n8n-workflow';
import { extractResources } from './resources';
import { extractActions } from './actions';
import { describeEntity, fieldsToColumns, type EntityField } from './schema';
import { OPERATION_OPTIONS, ROUTES, type OperationValue } from './operations';
import { assembleActionBody, assembleEntityBody } from './body';
import { entityApiBase, fetchSwagger } from './swagger';
import type { SchemaCache } from './cache';

const CRED = 'acumaticaOAuth2Api';

// Where a node gets its schema: a build-time cache (Default nodes, instant/offline)
// or a live fetch of the endpoint's swagger (custom endpoint node).
export type SchemaSource = { cache: () => SchemaCache } | { fetch: true };

interface Provider {
  resources(): INodePropertyOptions[];
  actions(entity: string): INodePropertyOptions[];
  columns(entity: string): ResourceMapperField[];
  fields(entity: string): EntityField[];
}

async function getProvider(
  ctx: ILoadOptionsFunctions | IExecuteFunctions,
  source: SchemaSource,
): Promise<Provider> {
  if ('cache' in source) {
    const cache = source.cache();
    return {
      resources: () => cache.resources,
      actions: (entity) => cache.actions[entity] ?? [],
      columns: (entity) => fieldsToColumns(cache.fields[entity] ?? []),
      fields: (entity) => cache.fields[entity] ?? [],
    };
  }
  const endpointName = ctx.getNodeParameter('endpointName', 0) as string;
  const version = ctx.getNodeParameter('version', 0) as string;
  const doc = await fetchSwagger(ctx, endpointName, version);
  return {
    resources: () => extractResources(doc),
    actions: (entity) => extractActions(doc, entity),
    columns: (entity) => fieldsToColumns(describeEntity(doc, entity)),
    fields: (entity) => describeEntity(doc, entity),
  };
}

export interface NodeConfig {
  displayName: string;
  name: string;
  description: string;
  endpointName?: string;
  version?: string;
  customEndpoint?: boolean;
}

function endpointProperties(config: NodeConfig): INodeProperties[] {
  if (config.customEndpoint) {
    return [
      {
        displayName: 'Endpoint Name',
        name: 'endpointName',
        type: 'string',
        default: 'Default',
        required: true,
        description: 'The Acumatica endpoint name, e.g. Default or JMS.CRM',
      },
      {
        displayName: 'Endpoint Version',
        name: 'version',
        type: 'string',
        default: '',
        required: true,
        placeholder: '24.200.001',
        description: 'The endpoint version, e.g. 24.200.001 or 1.0',
      },
    ];
  }
  return [
    { displayName: 'Endpoint Name', name: 'endpointName', type: 'hidden', default: config.endpointName },
    { displayName: 'Endpoint Version', name: 'version', type: 'hidden', default: config.version },
  ];
}

function properties(config: NodeConfig): INodeProperties[] {
  return [
    ...endpointProperties(config),
    {
      displayName: 'Resource',
      name: 'resource',
      type: 'options',
      noDataExpression: true,
      default: '',
      typeOptions: { loadOptionsMethod: 'getResources', loadOptionsDependsOn: ['endpointName', 'version'] },
      description: 'The Acumatica entity to operate on',
    },
    {
      displayName: 'Operation',
      name: 'operation',
      type: 'options',
      noDataExpression: true,
      default: 'getList',
      options: OPERATION_OPTIONS,
    },
    {
      displayName: 'Record ID or Keys',
      name: 'recordId',
      type: 'string',
      default: '',
      required: true,
      placeholder: 'SO/000001',
      description:
        'The record session ID (GUID) or the slash-delimited values of its key fields, e.g. SO/000001',
      displayOptions: { show: { operation: ['get', 'delete', 'attachFile'] } },
    },
    {
      displayName: 'File Name',
      name: 'filename',
      type: 'string',
      default: '',
      required: true,
      description: 'The name of the file to attach, including the extension',
      displayOptions: { show: { operation: ['attachFile'] } },
    },
    {
      displayName: 'Input Binary Field',
      name: 'binaryPropertyName',
      type: 'string',
      default: 'data',
      required: true,
      description: 'The name of the input binary field containing the file to upload',
      displayOptions: { show: { operation: ['attachFile'] } },
    },
    {
      displayName: 'Action Name',
      name: 'actionName',
      type: 'options',
      default: '',
      typeOptions: { loadOptionsMethod: 'getActions', loadOptionsDependsOn: ['resource'] },
      description: 'The workflow action to invoke',
      displayOptions: { show: { operation: ['invokeAction'] } },
    },
    {
      displayName: 'Parameters',
      name: 'parameters',
      type: 'json',
      default: '{}',
      description: 'The action parameters object',
      displayOptions: { show: { operation: ['invokeAction'] } },
    },
    {
      displayName: 'Fields',
      name: 'fields',
      type: 'resourceMapper',
      default: { mappingMode: 'defineBelow', value: null },
      noDataExpression: true,
      typeOptions: {
        loadOptionsDependsOn: ['resource'],
        resourceMapper: {
          resourceMapperMethod: 'getMappingColumns',
          mode: 'add',
          fieldWords: { singular: 'field', plural: 'fields' },
          addAllFields: true,
          multiKeyMatch: false,
          supportAutoMap: false,
        },
      },
      displayOptions: { show: { operation: ['upsert', 'invokeAction'] } },
    },
    {
      displayName: 'Query Parameters',
      name: 'queryParameters',
      type: 'collection',
      placeholder: 'Add Query Parameter',
      default: {},
      displayOptions: { show: { operation: ['getList', 'get'] } },
      options: [
        { displayName: 'Filter ($filter)', name: '$filter', type: 'string', default: '', description: 'Conditions that determine which records are selected' },
        { displayName: 'Select ($select)', name: '$select', type: 'string', default: '', description: 'The fields of the entity to return' },
        { displayName: 'Expand ($expand)', name: '$expand', type: 'string', default: '', description: 'Linked and detail entities to expand' },
        { displayName: 'Custom ($custom)', name: '$custom', type: 'string', default: '', description: 'Fields not defined in the contract to return' },
        { displayName: 'Top ($top)', name: '$top', type: 'number', default: 0, description: 'The number of records to return' },
        { displayName: 'Skip ($skip)', name: '$skip', type: 'number', default: 0, description: 'The number of records to skip' },
      ],
    },
  ];
}

export function makeDescription(config: NodeConfig): INodeTypeDescription {
  return {
    displayName: config.displayName,
    name: config.name,
    icon: 'file:acu.png',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: config.description,
    defaults: { name: 'Acumatica' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: CRED, required: true }],
    properties: properties(config),
  };
}

export function makeMethods(source: SchemaSource) {
  return {
    loadOptions: {
      async getResources(this: ILoadOptionsFunctions) {
        return (await getProvider(this, source)).resources();
      },
      async getActions(this: ILoadOptionsFunctions) {
        const resource = this.getNodeParameter('resource') as string;
        if (!resource) return [];
        return (await getProvider(this, source)).actions(resource);
      },
    },
    resourceMapping: {
      async getMappingColumns(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
        const resource = this.getNodeParameter('resource') as string;
        if (!resource) return { fields: [] };
        return { fields: (await getProvider(this, source)).columns(resource) };
      },
    },
  };
}

export function makeExecute(source: SchemaSource) {
  return async function execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];

    const endpointName = this.getNodeParameter('endpointName', 0) as string;
    const version = this.getNodeParameter('version', 0) as string;
    const credentials = await this.getCredentials(CRED);
    const base = entityApiBase(String(credentials.url), endpointName, version);
    const provider = await getProvider(this, source);

    for (let i = 0; i < items.length; i++) {
      const resource = this.getNodeParameter('resource', i) as string;
      const operation = this.getNodeParameter('operation', i) as OperationValue;
      const route = ROUTES[operation];

      const params: Record<string, string> = {};
      if (operation === 'get' || operation === 'delete' || operation === 'attachFile') {
        params.recordId = this.getNodeParameter('recordId', i) as string;
      }
      if (operation === 'attachFile') {
        params.filename = this.getNodeParameter('filename', i) as string;
      }
      if (operation === 'invokeAction') {
        params.actionName = this.getNodeParameter('actionName', i) as string;
      }

      const requestOptions: IHttpRequestOptions = {
        method: route.method,
        url: base + route.buildPath(resource, params),
        json: true,
      };

      if (route.query) {
        const raw = this.getNodeParameter('queryParameters', i, {}) as IDataObject;
        const qs: IDataObject = {};
        for (const [key, value] of Object.entries(raw)) {
          if (value !== undefined && value !== '' && value !== 0) qs[key] = value;
        }
        if (Object.keys(qs).length) requestOptions.qs = qs;
      }

      if (route.bodyMode === 'entity') {
        const mapped = (this.getNodeParameter('fields.value', i, {}) as IDataObject) ?? {};
        requestOptions.body = assembleEntityBody(provider.fields(resource), mapped);
      } else if (route.bodyMode === 'action') {
        const mapped = (this.getNodeParameter('fields.value', i, {}) as IDataObject) ?? {};
        let parameters = this.getNodeParameter('parameters', i, {}) as IDataObject | string;
        if (typeof parameters === 'string') parameters = parameters.trim() ? JSON.parse(parameters) : {};
        requestOptions.body = assembleActionBody(provider.fields(resource), mapped, parameters as IDataObject);
      } else if (route.bodyMode === 'binary') {
        const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
        requestOptions.body = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
        requestOptions.json = false;
        requestOptions.headers = { 'Content-Type': 'application/octet-stream' };
      }

      const response = await this.helpers.httpRequestWithAuthentication.call(this, CRED, requestOptions);

      if (Array.isArray(response)) {
        for (const entry of response) out.push({ json: entry as IDataObject, pairedItem: { item: i } });
      } else {
        out.push({ json: (response as IDataObject) || { success: true }, pairedItem: { item: i } });
      }
    }

    return [out];
  };
}
