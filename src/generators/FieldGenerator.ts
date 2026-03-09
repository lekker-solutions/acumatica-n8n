import { INodeProperties } from 'n8n-workflow';
import { OpenAPIV3 } from 'openapi-types';
import { extractRefName, isValueWrapperRef, getValueWrapperType } from './TypeMapper';
import { ParsedField, ParsedSchema, resolveRef } from './SchemaParser';

/**
 * Convert a PascalCase or camelCase property name to a human-readable display name.
 * Examples:
 *   "CustomerID"        → "Customer ID"
 *   "OrderNbr"          → "Order Nbr"
 *   "BillToAddress"     → "Bill To Address"
 *   "shipToAddressOverride" → "Ship To Address Override"
 */
export function toDisplayName(name: string): string {
	return name
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // ABCDef → ABC Def
		.replace(/([a-z\d])([A-Z])/g, '$1 $2')      // camelCase → camel Case
		.replace(/^./, (c) => c.toUpperCase())       // Capitalize first letter
		.trim();
}

/**
 * Return true if a field schema corresponds to a simple (non-object, non-array) type.
 * Simple types are: value wrapper $refs, direct string/number/boolean/dateTime.
 */
export function isSimpleField(
	field: ParsedField,
	openApiDoc: OpenAPIV3.Document,
): boolean {
	const { schema } = field;

	if ('$ref' in schema) {
		const refName = extractRefName((schema as OpenAPIV3.ReferenceObject).$ref);
		return isValueWrapperRef(refName);
	}

	const s = schema as OpenAPIV3.SchemaObject;
	// Enum fields are simple (options dropdown)
	if (s.enum && s.enum.length > 0) return true;
	// Object and array types are not simple
	if (s.type === 'object' || s.type === 'array') return false;
	// allOf with no direct type - treat as complex
	if (s.allOf) return false;
	// Primitives are simple
	return ['string', 'boolean', 'integer', 'number'].includes(s.type ?? '');
}

/**
 * Generate an n8n INodeProperties definition for a simple field.
 * Returns null if the field is not a simple type.
 */
export function generateSimpleField(
	field: ParsedField,
	resource: string,
	operations: string[],
	openApiDoc: OpenAPIV3.Document,
): INodeProperties | null {
	if (!isSimpleField(field, openApiDoc)) return null;

	const { schema } = field;
	const displayName = toDisplayName(field.name);
	const description = field.description;

	const displayOptions: INodeProperties['displayOptions'] = {
		show: {
			resource: [resource],
			operation: operations,
		},
	};

	// Handle $ref to value wrapper
	if ('$ref' in schema) {
		const refName = extractRefName((schema as OpenAPIV3.ReferenceObject).$ref);
		const type = getValueWrapperType(refName);

		let defaultValue: any = '';
		if (type === 'boolean') defaultValue = false;
		else if (type === 'number') defaultValue = 0;
		else if (type === 'dateTime') defaultValue = '';

		const prop: INodeProperties = {
			displayName,
			name: field.name,
			type,
			default: defaultValue,
			displayOptions,
		};
		if (description) prop.description = description;
		if (field.required) prop.required = true;
		return prop;
	}

	const s = schema as OpenAPIV3.SchemaObject;

	// Handle enum fields as options dropdown
	if (s.enum && s.enum.length > 0) {
		const prop: INodeProperties = {
			displayName,
			name: field.name,
			type: 'options',
			default: s.default ?? s.enum[0] ?? '',
			options: s.enum.map((value: any) => ({
				name: String(value),
				value,
			})),
			displayOptions,
		};
		if (description ?? s.description) prop.description = description ?? s.description;
		if (field.required) prop.required = true;
		return prop;
	}

	// Direct primitive types
	let type: INodeProperties['type'];
	let defaultValue: any;

	switch (s.type) {
		case 'string':
			if (s.format === 'date-time') {
				type = 'dateTime';
				defaultValue = s.default ?? '';
			} else {
				type = 'string';
				defaultValue = s.default ?? '';
			}
			break;
		case 'boolean':
			type = 'boolean';
			defaultValue = s.default ?? false;
			break;
		case 'integer':
		case 'number':
			type = 'number';
			defaultValue = s.default ?? 0;
			break;
		default:
			type = 'string';
			defaultValue = s.default ?? '';
	}

	const prop: INodeProperties = {
		displayName,
		name: field.name,
		type,
		default: defaultValue,
		displayOptions,
	};
	if (description ?? s.description) prop.description = description ?? s.description;
	if (field.required) prop.required = true;
	return prop;
}

/**
 * Generate n8n INodeProperties for all simple fields in a ParsedSchema.
 *
 * @param parsedSchema - The parsed resource schema
 * @param resource - The resource name (e.g., "SalesOrder") for displayOptions
 * @param operations - The operations to show these fields for (e.g., ["create", "upsert"])
 * @returns Array of INodeProperties for simple (non-object, non-array) fields
 */
export function generateSimpleFieldProperties(
	parsedSchema: ParsedSchema,
	resource: string,
	operations: string[],
): INodeProperties[] {
	const result: INodeProperties[] = [];

	for (const field of parsedSchema.fields) {
		const prop = generateSimpleField(field, resource, operations, parsedSchema.openApiDoc);
		if (prop !== null) {
			result.push(prop);
		}
	}

	return result;
}

/**
 * Generate n8n INodeProperties for all fields in a ParsedSchema.
 * Currently generates simple fields only; US-004 and US-005 will extend this
 * to include object (fixedCollection) and array fields.
 *
 * @param parsedSchema - The parsed resource schema
 * @param resource - The resource name for displayOptions
 * @param operations - The operations to show these fields for
 * @returns Array of INodeProperties definitions
 */
export function generateFieldProperties(
	parsedSchema: ParsedSchema,
	resource: string,
	operations: string[],
): INodeProperties[] {
	return generateSimpleFieldProperties(parsedSchema, resource, operations);
}
