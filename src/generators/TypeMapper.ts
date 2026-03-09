import { INodeProperties } from 'n8n-workflow';
import { OpenAPIV3 } from 'openapi-types';

/**
 * Acumatica value wrapper type names and their corresponding n8n property types.
 * Acumatica wraps primitive values in objects like { value: "CUST001" }.
 * These are treated as simple input fields in the UI.
 */
export const ACUMATICA_VALUE_WRAPPERS: Record<string, INodeProperties['type']> = {
	StringValue: 'string',
	BooleanValue: 'boolean',
	DecimalValue: 'number',
	DateTimeValue: 'dateTime',
	IntValue: 'number',
};

/**
 * Extract the schema name from a $ref string.
 * e.g. "#/components/schemas/StringValue" -> "StringValue"
 */
export function extractRefName(ref: string): string {
	return ref.split('/').pop() ?? '';
}

/**
 * Check if a $ref name corresponds to an Acumatica value wrapper type.
 */
export function isValueWrapperRef(refName: string): boolean {
	return refName in ACUMATICA_VALUE_WRAPPERS;
}

/**
 * Get the n8n property type for an Acumatica value wrapper ref name.
 * Returns 'string' as default for unknown wrappers.
 */
export function getValueWrapperType(refName: string): INodeProperties['type'] {
	return ACUMATICA_VALUE_WRAPPERS[refName] ?? 'string';
}

/**
 * Map an OpenAPI SchemaObject to an n8n INodeProperties definition.
 *
 * Returns a partial INodeProperties with empty name/displayName that callers
 * should extend with proper name and displayName values.
 *
 * Type mappings:
 *   string -> string (or dateTime for date-time format)
 *   boolean -> boolean
 *   integer/number -> number
 *   object -> collection
 *   array -> fixedCollection
 *   enum -> options (dropdown)
 */
export function mapSchemaToN8nProperty(schema: OpenAPIV3.SchemaObject): INodeProperties {
	// Handle enum fields as options dropdown
	if (schema.enum && schema.enum.length > 0) {
		return {
			displayName: '',
			name: '',
			type: 'options',
			default: schema.enum[0] ?? '',
			description: schema.description,
			options: schema.enum.map((value: any) => ({
				name: String(value),
				value: value,
			})),
		};
	}

	let type: INodeProperties['type'];
	let defaultValue: any;

	switch (schema.type) {
		case 'string':
			if (schema.format === 'date-time') {
				type = 'dateTime';
				defaultValue = '';
			} else {
				type = 'string';
				defaultValue = schema.default ?? '';
			}
			break;

		case 'boolean':
			type = 'boolean';
			defaultValue = schema.default ?? false;
			break;

		case 'integer':
		case 'number':
			type = 'number';
			defaultValue = schema.default ?? 0;
			break;

		case 'object':
			type = 'collection';
			defaultValue = {};
			break;

		case 'array':
			type = 'fixedCollection';
			defaultValue = {};
			break;

		default:
			type = 'string';
			defaultValue = '';
	}

	const property: INodeProperties = {
		displayName: '',
		name: '',
		type,
		default: defaultValue,
	};

	if (schema.description) {
		property.description = schema.description;
	}

	return property;
}
