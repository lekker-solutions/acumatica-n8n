import {
  NodeApiError,
  NodeConnectionTypes,
  sleep,
  type IDataObject,
  type IExecuteFunctions,
  type IHttpRequestOptions,
  type ILoadOptionsFunctions,
  type INodeExecutionData,
  type INodeProperties,
  type INodeTypeDescription,
  type JsonObject,
  type ResourceMapperFields,
} from 'n8n-workflow';

import type { INodePropertyOptions, ResourceMapperField } from 'n8n-workflow';
import { extractResources } from './resources';
import { extractActions } from './actions';
import { describeEntity, fieldsToColumns, type EntityField } from './schema';
import { OPERATION_OPTIONS, ROUTES, type OperationValue } from './operations';
import { assembleActionBody, assembleEntityBody, type CustomEntry } from './body';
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
      hint: 'For multiple keys, separate them with "/" in the order shown on the Acumatica form. If a key value itself contains a slash, use the record GUID instead.',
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
      displayName: 'File ID',
      name: 'fileId',
      type: 'string',
      default: '',
      required: true,
      placeholder: '9be45eb7-f97d-400b-96a5-1c4cf82faa96',
      description: "The GUID of the file (the `id` from a record's expanded files list)",
      displayOptions: { show: { operation: ['downloadFile'] } },
    },
    {
      displayName: 'Binary Field',
      name: 'binaryPropertyName',
      type: 'string',
      default: 'data',
      required: true,
      description:
        'For Attach File, the input binary field to upload; for Download File, the output field to store the file in',
      displayOptions: { show: { operation: ['attachFile', 'downloadFile'] } },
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
      displayName: 'Custom Fields',
      name: 'customFields',
      type: 'fixedCollection',
      typeOptions: { multipleValues: true },
      placeholder: 'Add Custom Field',
      default: {},
      description:
        'Custom (non-contract) fields to set, addressed by their Acumatica data view and field name',
      displayOptions: { show: { operation: ['upsert', 'invokeAction'] } },
      options: [
        {
          name: 'field',
          displayName: 'Custom Field',
          values: [
            {
              displayName: 'View Name',
              name: 'view',
              type: 'string',
              default: '',
              required: true,
              placeholder: 'ItemSettings',
              description: 'The data view the field belongs to (Inspect Element → View Name)',
            },
            {
              displayName: 'Field Name',
              name: 'field',
              type: 'string',
              default: '',
              required: true,
              placeholder: 'UsrRepairItemType',
              description:
                'The field name (Inspect Element → Data Field); for a user-defined field use Attribute<AttributeID>',
            },
            {
              displayName: 'Type',
              name: 'type',
              type: 'string',
              default: 'CustomStringField',
              description:
                'Acumatica custom field type token, e.g. CustomStringField, CustomDecimalField, CustomBooleanField, CustomDateTimeField',
            },
            { displayName: 'Value', name: 'value', type: 'string', default: '' },
          ],
        },
      ],
    },
    {
      displayName: 'Return All',
      name: 'returnAll',
      type: 'boolean',
      default: false,
      description: 'Whether to return all records by paging through the results',
      displayOptions: { show: { operation: ['getList'] } },
    },
    {
      displayName: 'Limit',
      name: 'limit',
      type: 'number',
      default: 100,
      typeOptions: { minValue: 1 },
      description: 'Max number of results to return',
      displayOptions: { show: { operation: ['getList'], returnAll: [false] } },
    },
    {
      displayName: 'Query Parameters',
      name: 'queryParameters',
      type: 'collection',
      placeholder: 'Add Query Parameter',
      default: {},
      displayOptions: { show: { operation: ['getList', 'get', 'upsert'] } },
      options: [
        { displayName: 'Filter ($filter)', name: '$filter', type: 'string', default: '', description: 'Conditions that determine which records are selected' },
        { displayName: 'Select ($select)', name: '$select', type: 'string', default: '', description: 'The fields of the entity to return' },
        { displayName: 'Expand ($expand)', name: '$expand', type: 'string', default: '', description: 'Linked and detail entities to expand (required to return nested entities)' },
        { displayName: 'Custom ($custom)', name: '$custom', type: 'string', default: '', description: 'Custom (non-contract) fields to return, e.g. ItemSettings.UsrRepairItemType (top-level) or Document/DocumentSettings.UsrField (detail)' },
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
    usableAsTool: true,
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

interface FullResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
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

    const request = (options: IHttpRequestOptions) =>
      this.helpers.httpRequestWithAuthentication.call(this, CRED, options);

    for (let i = 0; i < items.length; i++) {
      try {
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
        if (operation === 'downloadFile') {
          params.fileId = this.getNodeParameter('fileId', i) as string;
        }

        const requestOptions: IHttpRequestOptions = {
          method: route.method,
          url: base + route.buildPath(resource, params),
          json: true,
        };

        const qs: IDataObject = {};
        if (route.query) {
          const raw = this.getNodeParameter('queryParameters', i, {}) as IDataObject;
          for (const [key, value] of Object.entries(raw)) {
            if (value !== undefined && value !== '') qs[key] = value;
          }
        }

        if (route.bodyMode === 'entity') {
          const mapped = (this.getNodeParameter('fields.value', i, {}) as IDataObject) ?? {};
          const custom = ((this.getNodeParameter('customFields', i, {}) as IDataObject).field as CustomEntry[]) ?? [];
          requestOptions.body = assembleEntityBody(provider.fields(resource), mapped, custom);
        } else if (route.bodyMode === 'action') {
          const mapped = (this.getNodeParameter('fields.value', i, {}) as IDataObject) ?? {};
          const custom = ((this.getNodeParameter('customFields', i, {}) as IDataObject).field as CustomEntry[]) ?? [];
          let parameters = this.getNodeParameter('parameters', i, {}) as IDataObject | string;
          if (typeof parameters === 'string') parameters = parameters.trim() ? JSON.parse(parameters) : {};
          requestOptions.body = assembleActionBody(provider.fields(resource), mapped, parameters as IDataObject, custom);
        } else if (route.bodyMode === 'binary') {
          const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
          requestOptions.body = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
          requestOptions.json = false;
          requestOptions.headers = { 'Content-Type': 'application/octet-stream' };
        }

        // Get List: Acumatica returns all records when $top is absent (which can hit the
        // SQL Resource Governor limit) and exposes no total count — so page until a short
        // batch when returning all, otherwise cap at the limit.
        if (operation === 'getList') {
          if (this.getNodeParameter('returnAll', i, false) as boolean) {
            const pageSize = 200;
            for (let skip = 0; ; skip += pageSize) {
              const page = (await request({ ...requestOptions, qs: { ...qs, $top: pageSize, $skip: skip } })) as IDataObject[];
              const batch = Array.isArray(page) ? page : [];
              for (const entry of batch) out.push({ json: entry, pairedItem: { item: i } });
              if (batch.length < pageSize) break;
            }
            continue;
          }
          qs.$top = this.getNodeParameter('limit', i, 100) as number;
        }

        // Invoke Action: a 202 means the action runs asynchronously; poll the Location URL
        // until it stops returning 202 (204 signals completion).
        if (operation === 'invokeAction') {
          let response = (await request({ ...requestOptions, returnFullResponse: true })) as FullResponse;
          for (let polls = 0; response.statusCode === 202 && response.headers.location && polls < 60; polls++) {
            await sleep(1000);
            response = (await request({ method: 'GET', url: response.headers.location, json: true, returnFullResponse: true })) as FullResponse;
          }
          const body = response.body as IDataObject;
          out.push({
            json: body && Object.keys(body).length ? body : { success: true, statusCode: response.statusCode },
            pairedItem: { item: i },
          });
          continue;
        }

        // Download File: the response is the raw file content; capture it as binary and
        // recover the filename/MIME type from the response headers.
        if (operation === 'downloadFile') {
          const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
          const response = (await request({
            ...requestOptions,
            json: false,
            encoding: 'arraybuffer',
            returnFullResponse: true,
          })) as FullResponse;
          const buffer = Buffer.from(response.body as ArrayBuffer);
          const disposition = response.headers['content-disposition'] ?? '';
          const match = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(disposition);
          const fileName = match ? decodeURIComponent(match[1]) : undefined;
          const mimeType = response.headers['content-type']?.split(';')[0] || undefined;
          const binaryData = await this.helpers.prepareBinaryData(buffer, fileName, mimeType);
          out.push({
            json: { fileId: params.fileId, fileName: fileName ?? null, mimeType: mimeType ?? null },
            binary: { [binaryPropertyName]: binaryData },
            pairedItem: { item: i },
          });
          continue;
        }

        if (Object.keys(qs).length) requestOptions.qs = qs;
        const response = await request(requestOptions);
        if (Array.isArray(response)) {
          for (const entry of response) out.push({ json: entry as IDataObject, pairedItem: { item: i } });
        } else {
          out.push({ json: (response as IDataObject) || { success: true }, pairedItem: { item: i } });
        }
      } catch (error) {
        if (this.continueOnFail()) {
          out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
          continue;
        }
        throw new NodeApiError(this.getNode(), error as JsonObject);
      }
    }

    return [out];
  };
}
