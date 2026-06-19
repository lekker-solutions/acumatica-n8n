import type { INodePropertyOptions } from 'n8n-workflow';

export type OperationValue =
  | 'getList'
  | 'getByKeys'
  | 'getById'
  | 'upsert'
  | 'deleteByKeys'
  | 'deleteById'
  | 'invokeAction'
  | 'attachFile';

export interface OperationRoute {
  method: 'GET' | 'PUT' | 'DELETE' | 'POST';
  buildPath: (entity: string, params: Record<string, string>) => string;
  query?: boolean;
  bodyMode?: 'entity' | 'action' | 'binary';
}

// The eight Acumatica contract archetypes exposed per entity, in display order.
export const OPERATION_OPTIONS: INodePropertyOptions[] = [
  { name: 'Get List', value: 'getList', action: 'Get many records', description: 'Retrieve a list of records' },
  { name: 'Get by Keys', value: 'getByKeys', action: 'Get a record by key fields', description: 'Retrieve one record by its business key' },
  { name: 'Get by ID', value: 'getById', action: 'Get a record by session ID', description: 'Retrieve one record by its internal session ID' },
  { name: 'Create/Update', value: 'upsert', action: 'Create or update a record', description: 'Insert or update a record (PUT)' },
  { name: 'Delete by Keys', value: 'deleteByKeys', action: 'Delete a record by key fields', description: 'Delete one record by its business key' },
  { name: 'Delete by ID', value: 'deleteById', action: 'Delete a record by session ID', description: 'Delete one record by its internal session ID' },
  { name: 'Invoke Action', value: 'invokeAction', action: 'Invoke a workflow action', description: 'Invoke a named workflow action on a record' },
  { name: 'Attach File', value: 'attachFile', action: 'Attach a file to a record', description: 'Upload a file and attach it to a record' },
];

export const ROUTES: Record<OperationValue, OperationRoute> = {
  getList: { method: 'GET', buildPath: (e) => `/${e}`, query: true },
  getByKeys: { method: 'GET', buildPath: (e, p) => `/${e}/${p.ids}`, query: true },
  getById: { method: 'GET', buildPath: (e, p) => `/${e}/${p.id}`, query: true },
  upsert: { method: 'PUT', buildPath: (e) => `/${e}`, bodyMode: 'entity' },
  deleteByKeys: { method: 'DELETE', buildPath: (e, p) => `/${e}/${p.ids}` },
  deleteById: { method: 'DELETE', buildPath: (e, p) => `/${e}/${p.id}` },
  invokeAction: { method: 'POST', buildPath: (e, p) => `/${e}/${p.actionName}`, bodyMode: 'action' },
  attachFile: { method: 'PUT', buildPath: (e, p) => `/${e}/${p.ids}/files/${p.filename}`, bodyMode: 'binary' },
};
