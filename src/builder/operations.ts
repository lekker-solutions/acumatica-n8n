import type { INodePropertyOptions } from 'n8n-workflow';

export type OperationValue =
  | 'getList'
  | 'get'
  | 'upsert'
  | 'delete'
  | 'invokeAction'
  | 'attachFile'
  | 'downloadFile';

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
  { name: 'Download File', value: 'downloadFile', action: 'Download a file', description: 'Download an attached file by its ID' },
];

const enc = encodeURIComponent;
// A record identifier is either a GUID or slash-delimited business keys; the slash is a
// separator, so encode each key segment but preserve the slashes between them.
const encKeys = (id: string): string => id.split('/').map(enc).join('/');

export const ROUTES: Record<OperationValue, OperationRoute> = {
  getList: { method: 'GET', buildPath: (e) => `/${enc(e)}`, query: true },
  get: { method: 'GET', buildPath: (e, p) => `/${enc(e)}/${encKeys(p.recordId)}`, query: true },
  upsert: { method: 'PUT', buildPath: (e) => `/${enc(e)}`, query: true, bodyMode: 'entity' },
  delete: { method: 'DELETE', buildPath: (e, p) => `/${enc(e)}/${encKeys(p.recordId)}` },
  invokeAction: { method: 'POST', buildPath: (e, p) => `/${enc(e)}/${enc(p.actionName)}`, bodyMode: 'action' },
  attachFile: { method: 'PUT', buildPath: (e, p) => `/${enc(e)}/${encKeys(p.recordId)}/files/${enc(p.filename)}`, bodyMode: 'binary' },
  // Files are addressed by GUID under the endpoint base, independent of the entity.
  downloadFile: { method: 'GET', buildPath: (_e, p) => `/files/${enc(p.fileId)}` },
};
