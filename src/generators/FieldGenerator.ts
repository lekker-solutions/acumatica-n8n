import { INodeProperties } from 'n8n-workflow';
import { OpenAPIV3 } from 'openapi-types';
import { extractRefName, isValueWrapperRef, getValueWrapperType } from './TypeMapper';
import { ParsedField, ParsedSchema, resolveRef } from './SchemaParser';

const EXCLUDED_NESTED_FIELDS = new Set(['id', 'rowNumber', 'note', 'custom', 'error', 'files', '_links']);

/**
 * Generate a generic helpful description for a field that has no OpenAPI description.
 * Examples:
 *   "CustomerID" → "The unique identifier for the customer"
 *   "OrderNbr"   → "The order nbr"
 *   "Status"     → "The status"
 */
function generateGenericDescription(name: string, displayName: string): string {
	if (/ID$/i.test(name)) {
		const entity = displayName.replace(/ ID$/i, '').toLowerCase();
		return `The unique identifier for the ${entity}`;
	}
	return `The ${displayName.toLowerCase()}`;
}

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
 * Build the core INodeProperties for a simple field (without displayOptions).
 * Returns null if the field is not a simple type.
 */
function buildSimpleFieldBase(
	field: ParsedField,
	openApiDoc: OpenAPIV3.Document,
): INodeProperties | null {
	if (!isSimpleField(field, openApiDoc)) return null;

	const { schema } = field;
	const displayName = toDisplayName(field.name);
	const description = field.description;

	// Handle $ref to value wrapper
	if ('$ref' in schema) {
		const refName = extractRefName((schema as OpenAPIV3.ReferenceObject).$ref);
		const type = getValueWrapperType(refName);

		let defaultValue: any = '';
		if (type === 'boolean') defaultValue = false;
		else if (type === 'number') defaultValue = 0;
		else if (type === 'dateTime') defaultValue = '';

		const resolvedDescription = description ?? generateGenericDescription(field.name, displayName);
		const prop: INodeProperties = {
			displayName,
			name: field.name,
			type,
			default: defaultValue,
			description: resolvedDescription,
		};
		if (field.required) prop.required = true;
		return prop;
	}

	const s = schema as OpenAPIV3.SchemaObject;

	// Handle enum fields as options dropdown
	if (s.enum && s.enum.length > 0) {
		const resolvedDescription = description ?? s.description ?? generateGenericDescription(field.name, displayName);
		const prop: INodeProperties = {
			displayName,
			name: field.name,
			type: 'options',
			default: s.default ?? s.enum[0] ?? '',
			options: s.enum.map((value: any) => ({
				name: String(value),
				value,
			})),
			description: resolvedDescription,
		};
		if (field.required) prop.required = true;
		return prop;
	}

	// Direct primitive types
	let type: INodeProperties['type'];
	let defaultValue: any;
	const typeOptions: Record<string, any> = {};

	switch (s.type) {
		case 'string':
			if (s.format === 'date-time') {
				type = 'dateTime';
				defaultValue = s.default ?? '';
			} else {
				type = 'string';
				defaultValue = s.default ?? '';
				if (s.maxLength !== undefined) typeOptions.maxLength = s.maxLength;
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
			if (s.minimum !== undefined) typeOptions.minValue = s.minimum;
			if (s.maximum !== undefined) typeOptions.maxValue = s.maximum;
			break;
		default:
			type = 'string';
			defaultValue = s.default ?? '';
	}

	const resolvedDescription = description ?? s.description ?? generateGenericDescription(field.name, displayName);
	const prop: INodeProperties = {
		displayName,
		name: field.name,
		type,
		default: defaultValue,
		description: resolvedDescription,
	};
	if (field.required) prop.required = true;
	if (Object.keys(typeOptions).length > 0) prop.typeOptions = typeOptions;
	return prop;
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
	const base = buildSimpleFieldBase(field, openApiDoc);
	if (!base) return null;

	base.displayOptions = {
		show: {
			resource: [resource],
			operation: operations,
		},
	};
	return base;
}

/**
 * Detect whether a field is an array type.
 */
export function isArrayField(field: ParsedField): boolean {
	const { schema } = field;
	if ('$ref' in schema) return false;
	const s = schema as OpenAPIV3.SchemaObject;
	return s.type === 'array';
}

/**
 * Generate an n8n fixedCollection INodeProperties for an array field.
 * Returns null if the field is not an array type.
 *
 * @param field - The array field to generate for
 * @param resource - The resource name (for top-level displayOptions only)
 * @param operations - The operations (for top-level displayOptions only)
 * @param openApiDoc - The full OpenAPI document (for resolving $refs)
 * @param depth - Current recursion depth
 */
export function generateArrayField(
	field: ParsedField,
	resource: string,
	operations: string[],
	openApiDoc: OpenAPIV3.Document,
	depth: number = 0,
): INodeProperties | null {
	if (depth > 5) return null;
	if (!isArrayField(field)) return null;

	const s = field.schema as OpenAPIV3.ArraySchemaObject;
	const items = s.items as OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject | undefined;
	if (!items) return null;

	// Resolve the item schema
	let itemSchema: OpenAPIV3.SchemaObject | null = null;
	if ('$ref' in items) {
		itemSchema = resolveRef((items as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
	} else {
		itemSchema = items as OpenAPIV3.SchemaObject;
	}

	if (!itemSchema) return null;

	// Generate child fields from the item schema
	const values: INodeProperties[] = [];

	if (itemSchema.type === 'object' || itemSchema.properties || itemSchema.allOf) {
		// Array of objects - extract and generate child fields
		let childFields: ParsedField[] = [];

		if (itemSchema.allOf) {
			const mergedProperties: Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject> = {};
			const mergedRequired: string[] = [];
			for (const entry of itemSchema.allOf) {
				let entrySchema: OpenAPIV3.SchemaObject | null;
				if ('$ref' in entry) {
					entrySchema = resolveRef((entry as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
				} else {
					entrySchema = entry as OpenAPIV3.SchemaObject;
				}
				if (!entrySchema) continue;
				const props = (entrySchema.properties as Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject>) ?? {};
				Object.assign(mergedProperties, props);
				mergedRequired.push(...(entrySchema.required ?? []));
			}
			childFields = extractChildFields({ type: 'object', properties: mergedProperties, required: mergedRequired });
		} else {
			childFields = extractChildFields(itemSchema);
		}

		for (const child of childFields) {
			if (isSimpleField(child, openApiDoc)) {
				const simpleProp = buildSimpleFieldBase(child, openApiDoc);
				if (simpleProp) values.push(simpleProp);
			} else if (isObjectField(child, openApiDoc)) {
				const nestedProp = generateObjectField(child, resource, operations, openApiDoc, depth + 1);
				if (nestedProp) values.push(nestedProp);
			} else if (isArrayField(child)) {
				const nestedProp = generateArrayField(child, resource, operations, openApiDoc, depth + 1);
				if (nestedProp) values.push(nestedProp);
			}
		}
	} else {
		// Array of primitives - generate a single "value" field
		const primitiveField: ParsedField = {
			name: 'value',
			schema: itemSchema,
			required: false,
			description: field.description,
		};
		const simpleProp = buildSimpleFieldBase(primitiveField, openApiDoc);
		if (simpleProp) values.push(simpleProp);
	}

	if (values.length === 0) return null;

	const displayName = toDisplayName(field.name);
	const itemName = field.name.charAt(0).toLowerCase() + field.name.slice(1);
	// Singularize: strip trailing 's' if present for the item label
	const itemDisplayName = displayName.endsWith('s') ? displayName.slice(0, -1) : displayName + ' Item';

	const prop: INodeProperties = {
		displayName,
		name: field.name,
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		default: {},
		options: [
			{
				displayName: itemDisplayName,
				name: itemName,
				values,
			},
		],
	};

	if (field.description) prop.description = field.description;

	// Only add displayOptions at the top level
	if (depth === 0) {
		prop.displayOptions = {
			show: {
				resource: [resource],
				operation: operations,
			},
		};
	}

	return prop;
}

/**
 * Detect whether a field is a nested object (not a value wrapper, not a primitive, not an array).
 */
export function isObjectField(
	field: ParsedField,
	openApiDoc: OpenAPIV3.Document,
): boolean {
	const { schema } = field;

	if ('$ref' in schema) {
		const refName = extractRefName((schema as OpenAPIV3.ReferenceObject).$ref);
		// Value wrappers are simple, not objects
		if (isValueWrapperRef(refName)) return false;
		// Any other $ref is a nested object
		const resolved = resolveRef((schema as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
		return resolved !== null && (resolved.type === 'object' || !!resolved.properties || !!resolved.allOf);
	}

	const s = schema as OpenAPIV3.SchemaObject;
	return s.type === 'object' && !s.enum;
}

/**
 * Extract ParsedFields from a SchemaObject's properties.
 */
function extractChildFields(
	schema: OpenAPIV3.SchemaObject,
): ParsedField[] {
	const properties = (schema.properties as Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject>) ?? {};
	const requiredSet = new Set(schema.required ?? []);

	return Object.entries(properties)
		.filter(([name]) => !EXCLUDED_NESTED_FIELDS.has(name))
		.map(([name, propSchema]) => {
			const description = !('$ref' in propSchema)
				? (propSchema as OpenAPIV3.SchemaObject).description
				: undefined;
			return {
				name,
				schema: propSchema,
				required: requiredSet.has(name),
				description,
			};
		});
}

/**
 * Generate an n8n fixedCollection INodeProperties for a nested object field.
 * Returns null if the field is not a nested object type.
 *
 * @param field - The field to generate for
 * @param resource - The resource name (for top-level displayOptions only)
 * @param operations - The operations (for top-level displayOptions only)
 * @param openApiDoc - The full OpenAPI document (for resolving $refs)
 * @param depth - Current recursion depth (0 = top-level, increment for nested)
 */
export function generateObjectField(
	field: ParsedField,
	resource: string,
	operations: string[],
	openApiDoc: OpenAPIV3.Document,
	depth: number = 0,
): INodeProperties | null {
	if (depth > 5) return null; // guard against infinite recursion

	if (!isObjectField(field, openApiDoc)) return null;

	// Resolve the schema for this object field
	let objSchema: OpenAPIV3.SchemaObject | null = null;

	if ('$ref' in field.schema) {
		objSchema = resolveRef((field.schema as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
	} else {
		const s = field.schema as OpenAPIV3.SchemaObject;
		if (s.type === 'object') objSchema = s;
	}

	if (!objSchema) return null;

	// Handle allOf in the resolved schema
	let childFields: ParsedField[] = [];
	if (objSchema.allOf) {
		const mergedProperties: Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject> = {};
		const mergedRequired: string[] = [];
		for (const entry of objSchema.allOf) {
			let entrySchema: OpenAPIV3.SchemaObject | null;
			if ('$ref' in entry) {
				entrySchema = resolveRef((entry as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
			} else {
				entrySchema = entry as OpenAPIV3.SchemaObject;
			}
			if (!entrySchema) continue;
			const props = (entrySchema.properties as Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject>) ?? {};
			Object.assign(mergedProperties, props);
			mergedRequired.push(...(entrySchema.required ?? []));
		}
		const merged: OpenAPIV3.SchemaObject = { type: 'object', properties: mergedProperties, required: mergedRequired };
		childFields = extractChildFields(merged);
	} else {
		childFields = extractChildFields(objSchema);
	}

	// Generate child INodeProperties recursively
	const values: INodeProperties[] = [];
	for (const child of childFields) {
		if (isSimpleField(child, openApiDoc)) {
			const simpleProp = buildSimpleFieldBase(child, openApiDoc);
			if (simpleProp) values.push(simpleProp);
		} else if (isObjectField(child, openApiDoc)) {
			const nestedProp = generateObjectField(child, resource, operations, openApiDoc, depth + 1);
			if (nestedProp) values.push(nestedProp);
		} else if (isArrayField(child)) {
			const nestedProp = generateArrayField(child, resource, operations, openApiDoc, depth + 1);
			if (nestedProp) values.push(nestedProp);
		}
	}

	if (values.length === 0) return null;

	const displayName = toDisplayName(field.name);
	const collectionName = field.name.charAt(0).toLowerCase() + field.name.slice(1);

	const prop: INodeProperties = {
		displayName,
		name: field.name,
		type: 'fixedCollection',
		typeOptions: { multipleValues: false },
		default: {},
		options: [
			{
				displayName,
				name: collectionName,
				values,
			},
		],
	};

	if (field.description) prop.description = field.description;

	// Only add displayOptions at the top level
	if (depth === 0) {
		prop.displayOptions = {
			show: {
				resource: [resource],
				operation: operations,
			},
		};
	}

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
 * Generates simple fields, fixedCollection for nested objects, and fixedCollection (multipleValues) for arrays.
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
	const result: INodeProperties[] = [];

	for (const field of parsedSchema.fields) {
		if (isSimpleField(field, parsedSchema.openApiDoc)) {
			const prop = generateSimpleField(field, resource, operations, parsedSchema.openApiDoc);
			if (prop) result.push(prop);
		} else if (isObjectField(field, parsedSchema.openApiDoc)) {
			const prop = generateObjectField(field, resource, operations, parsedSchema.openApiDoc, 0);
			if (prop) result.push(prop);
		} else if (isArrayField(field)) {
			const prop = generateArrayField(field, resource, operations, parsedSchema.openApiDoc, 0);
			if (prop) result.push(prop);
		}
	}

	return result;
}
