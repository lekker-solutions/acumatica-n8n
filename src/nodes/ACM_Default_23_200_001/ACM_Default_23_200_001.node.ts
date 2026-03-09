import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	INodeProperties,
	NodeConnectionTypes,
} from 'n8n-workflow';
import { generatedProperties } from './generated-properties';
import { buildODataFilter, FilterEntry } from '../../generators/FilterGenerator';

/**
 * Build an OData $filter string by reading filter fixedCollection parameters
 * for the current resource. Skips filters with empty/default values.
 */
function readFilterString(
	executeFn: IExecuteFunctions,
	properties: INodeProperties[],
	resource: string,
	itemIndex: number,
): string | undefined {
	const entries: FilterEntry[] = [];

	for (const prop of properties) {
		if (prop.type !== 'fixedCollection') continue;
		if (!prop.name.endsWith('Filter') || prop.name === 'customFilter') continue;

		const show = prop.displayOptions?.show as Record<string, string[]> | undefined;
		if (!show?.resource?.includes(resource)) continue;

		let filterVal: Record<string, any>;
		try {
			filterVal = executeFn.getNodeParameter(prop.name, itemIndex) as Record<string, any>;
		} catch {
			continue;
		}

		if (!filterVal || Object.keys(filterVal).length === 0) continue;

		const optionKey = Object.keys(filterVal)[0];
		if (!optionKey) continue;
		const filterData = filterVal[optionKey] as { operator?: string; value?: any } | undefined;
		if (!filterData?.operator) continue;
		if (filterData.value === '' || filterData.value === null || filterData.value === undefined) continue;

		const fieldName = prop.name.slice(0, -6); // remove 'Filter' suffix
		const collections = prop.options as Array<{ values?: INodeProperties[] }> | undefined;
		const valueSubField = collections?.[0]?.values?.find((v) => v.name === 'value');

		let filterType: FilterEntry['filterType'] = 'string';
		let odataPath: string;

		if (valueSubField?.type === 'options') {
			filterType = 'enum';
			odataPath = fieldName;
		} else if (valueSubField?.type === 'number') {
			filterType = 'number';
			odataPath = `${fieldName}/value`;
		} else if (valueSubField?.type === 'boolean') {
			filterType = 'boolean';
			odataPath = `${fieldName}/value`;
		} else if (valueSubField?.type === 'dateTime') {
			filterType = 'dateTime';
			odataPath = `${fieldName}/value`;
		} else {
			filterType = 'string';
			odataPath = `${fieldName}/value`;
		}

		entries.push({ odataPath, filterType, operator: filterData.operator, value: filterData.value });
	}

	let customFilter = '';
	try {
		customFilter = executeFn.getNodeParameter('customFilter', itemIndex, '') as string;
	} catch { /* customFilter parameter may not be present */ }

	return buildODataFilter(entries, customFilter);
}

/**
 * Recursively wrap primitive values for Acumatica API format.
 * Acumatica expects all field values as { value: x } wrapper objects.
 * Nested objects and arrays have their leaf values wrapped recursively.
 */
function wrapAcumaticaValues(data: any): any {
	if (data === null || data === undefined) return data;

	if (Array.isArray(data)) {
		return data.map((item) => wrapAcumaticaValues(item));
	}

	if (typeof data === 'object') {
		const result: Record<string, any> = {};
		for (const [key, val] of Object.entries(data)) {
			if (val === null || val === undefined) continue;
			result[key] = wrapAcumaticaValues(val);
		}
		return result;
	}

	// Primitive value - wrap in Acumatica format
	return { value: data };
}

/**
 * Build a request body from typed node parameters for write operations.
 * Reads all fields that match the current resource+operation in displayOptions.
 * For fixedCollections, unwraps the option key to get the nested value.
 */
function buildBody(
	executeFn: IExecuteFunctions,
	properties: INodeProperties[],
	resource: string,
	operation: string,
	itemIndex: number,
): Record<string, any> {
	const body: Record<string, any> = {};
	const SKIP = new Set(['resource', 'operation', 'id', 'customFilter']);

	for (const prop of properties) {
		if (SKIP.has(prop.name)) continue;
		if (prop.name.endsWith('Filter')) continue;

		const show = prop.displayOptions?.show as Record<string, string[]> | undefined;
		if (!show?.resource?.includes(resource)) continue;
		if (!show.operation?.includes(operation)) continue;

		try {
			if (prop.type === 'fixedCollection') {
				const val = executeFn.getNodeParameter(prop.name, itemIndex) as Record<string, any>;
				if (!val || Object.keys(val).length === 0) continue;

				const optionKey = Object.keys(val)[0];
				if (!optionKey) continue;
				const innerValue = val[optionKey];

				if (innerValue === null || innerValue === undefined) continue;
				if (Array.isArray(innerValue) && innerValue.length === 0) continue;

				body[prop.name] = wrapAcumaticaValues(innerValue);
			} else if (prop.type === 'collection') {
				// Optional fields grouped into an "Additional Fields" collection
				const collectionVal = executeFn.getNodeParameter(prop.name, itemIndex, {}) as Record<string, any>;
				for (const [fieldName, fieldValue] of Object.entries(collectionVal)) {
					if (fieldValue === '' || fieldValue === null || fieldValue === undefined) continue;
					body[fieldName] = { value: fieldValue };
				}
			} else {
				const value = executeFn.getNodeParameter(prop.name, itemIndex);
				if (value === '' || value === null || value === undefined) continue;
				body[prop.name] = { value };
			}
		} catch {
			// Parameter not defined or inaccessible for this item
		}
	}

	return body;
}

export class ACM_Default_23_200_001 implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Acumatica API - Endpoint Default 23 200 001',
		name: 'acumaticaDefault23200001',
		icon: 'file:acu.png',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Interact with Acumatica Endpoint Default/23.200.001',
		defaults: { name: 'Acumatica 23.200.001' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'acumaticaOAuth2Api', required: true }],
		requestDefaults: {
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
			baseURL: '={{$credentials.url}}',
			qs: {
				company: '={{$credentials.company}}',
			},
		},
		properties: generatedProperties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const credentials = await this.getCredentials('acumaticaOAuth2Api');
		const baseURL = credentials.url as string;
		const company = credentials.company as string;
		const results: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			const resource = this.getNodeParameter('resource', i) as string;
			const operation = this.getNodeParameter('operation', i) as string;

			let method = 'GET';
			if (operation === 'upsert') method = 'PUT';
			else if (operation === 'create') method = 'POST';
			else if (operation === 'delete') method = 'DELETE';
			else if (operation === 'action') method = 'POST';

			// Build URL
			let url = `${baseURL}/entity/Default/23.200.001/${resource}`;

			// Append optional ID for get/delete/upsert by ID
			const id = this.getNodeParameter('id', i, '') as string;
			if (id) url += `/${id}`;

			// Build query string
			const qs: Record<string, string> = { company };

			if (operation === 'getList') {
				const filterStr = readFilterString(this, generatedProperties, resource, i);
				if (filterStr) qs['$filter'] = filterStr;
			}

			// Build body for write operations from typed parameters
			let body: Record<string, any> | undefined = undefined;
			if (['upsert', 'create', 'action'].includes(operation)) {
				body = buildBody(this, generatedProperties, resource, operation, i);
			}

			const response = await this.helpers.requestOAuth2.call(this, 'acumaticaOAuth2Api', {
				method,
				url,
				qs,
				body,
				json: true,
				headers: {
					'Accept': 'application/json',
					'Content-Type': 'application/json',
				},
			});

			const parsed = typeof response === 'string' ? JSON.parse(response) : response;
			const responseData = Array.isArray(parsed) ? parsed : [parsed];
			results.push(...responseData.map((item: any) => ({ json: item })));
		}

		return [results];
	}
}
