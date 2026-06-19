import type { INodePropertyOptions } from 'n8n-workflow';

export type OperationValue = 'getList' | 'get' | 'upsert' | 'delete' | 'invokeAction' | 'attachFile';

export interface OperationRoute {
  method: 'GET' | 'PUT' | 'DELETE' | 'POST';
  buildPath: (entity: string, params: Record<string, string>) => string;
  query?: boolean;
  bodyMode?: 'entity' | 'action' | 'binary';
}

// The Acumatica contract archetypes exposed per entity, in display order. Get/Delete
// take a single record identifier that is either the session ID (GUID) or the
// slash-delimited business keys — the same path segment serves both /{id} and /{ids}.
export const OPERATION_OPTIONS: INodePropertyOptions[] = [
  { name: 'Get List', value: 'getList', action: 'Get many records', description: 'Retrieve a list of records' },
  { name: 'Get', value: 'get', action: 'Get a record', description: 'Retrieve one record by ID or key fields' },
  { name: 'Create/Update', value: 'upsert', action: 'Create or update a record', description: 'Insert or update a record (PUT)' },
  { name: 'Delete', value: 'delete', action: 'Delete a record', description: 'Delete one record by ID or key fields' },
  { name: 'Invoke Action', value: 'invokeAction', action: 'Invoke a workflow action', description: 'Invoke a named workflow action on a record' },
  { name: 'Attach File', value: 'attachFile', action: 'Attach a file to a record', description: 'Upload a file and attach it to a record' },
];

export const ROUTES: Record<OperationValue, OperationRoute> = {
  getList: { method: 'GET', buildPath: (e) => `/${e}`, query: true },
  get: { method: 'GET', buildPath: (e, p) => `/${e}/${p.recordId}`, query: true },
  upsert: { method: 'PUT', buildPath: (e) => `/${e}`, bodyMode: 'entity' },
  delete: { method: 'DELETE', buildPath: (e, p) => `/${e}/${p.recordId}` },
  invokeAction: { method: 'POST', buildPath: (e, p) => `/${e}/${p.actionName}`, bodyMode: 'action' },
  attachFile: { method: 'PUT', buildPath: (e, p) => `/${e}/${p.recordId}/files/${p.filename}`, bodyMode: 'binary' },
};
