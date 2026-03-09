import { INodeProperties } from 'n8n-workflow';
import { OpenAPIV3 } from 'openapi-types';
import { extractRefName, isValueWrapperRef, getValueWrapperType } from './TypeMapper';
import { ParsedSchema, ParsedField, resolveRef } from './SchemaParser';
import { isSimpleField, toDisplayName } from './FieldGenerator';

/**
 * Describes a field suitable for use as a filter in OData queries.
 */
export interface FilterableField {
	/** Property name as it appears in the schema */
	name: string;
	/** Human-readable display name */
	displayName: string;
	/** The filter type determines which operators are available */
	filterType: 'string' | 'number' | 'dateTime' | 'boolean' | 'enum';
	/** Possible values for enum filters */
	enumValues?: string[];
	/**
	 * OData path used in filter expressions.
	 * For Acumatica value wrappers: "CustomerID/value"
	 * For plain primitives: "CustomerID"
	 */
	odataPath: string;
}

/**
 * Operators available per filter type.
 */
const STRING_OPERATORS = [
	{ name: 'Equals', value: 'eq' },
	{ name: 'Contains', value: 'contains' },
	{ name: 'Starts With', value: 'startswith' },
];

const NUMERIC_OPERATORS = [
	{ name: 'Equals', value: 'eq' },
	{ name: 'Greater Than', value: 'gt' },
	{ name: 'Greater Than or Equal', value: 'ge' },
	{ name: 'Less Than', value: 'lt' },
	{ name: 'Less Than or Equal', value: 'le' },
];

const DATETIME_OPERATORS = [
	{ name: 'Equals', value: 'eq' },
	{ name: 'After', value: 'gt' },
	{ name: 'On or After', value: 'ge' },
	{ name: 'Before', value: 'lt' },
	{ name: 'On or Before', value: 'le' },
];

const BOOLEAN_OPERATORS = [
	{ name: 'Equals', value: 'eq' },
];

const ENUM_OPERATORS = [
	{ name: 'Equals', value: 'eq' },
];

/**
 * Detect which fields in a parsed schema are suitable for use as filters.
 * Returns simple fields only (string, number, dateTime, boolean, enum).
 */
export function detectFilterableFields(
	parsedSchema: ParsedSchema,
): FilterableField[] {
	const result: FilterableField[] = [];
	const openApiDoc = parsedSchema.openApiDoc;

	for (const field of parsedSchema.fields) {
		if (!isSimpleField(field, openApiDoc)) continue;

		const filterable = toFilterableField(field, openApiDoc);
		if (filterable) result.push(filterable);
	}

	return result;
}

/**
 * Convert a ParsedField to a FilterableField descriptor.
 * Returns null if the field is not filterable.
 */
function toFilterableField(
	field: ParsedField,
	openApiDoc: OpenAPIV3.Document,
): FilterableField | null {
	const displayName = toDisplayName(field.name);
	const { schema } = field;

	// Value wrapper $ref
	if ('$ref' in schema) {
		const refName = extractRefName((schema as OpenAPIV3.ReferenceObject).$ref);
		if (!isValueWrapperRef(refName)) return null;

		const n8nType = getValueWrapperType(refName);
		let filterType: FilterableField['filterType'];

		if (n8nType === 'boolean') filterType = 'boolean';
		else if (n8nType === 'number') filterType = 'number';
		else if (n8nType === 'dateTime') filterType = 'dateTime';
		else filterType = 'string';

		return {
			name: field.name,
			displayName,
			filterType,
			odataPath: `${field.name}/value`,
		};
	}

	const s = schema as OpenAPIV3.SchemaObject;

	// Enum field
	if (s.enum && s.enum.length > 0) {
		return {
			name: field.name,
			displayName,
			filterType: 'enum',
			enumValues: s.enum.map(String),
			odataPath: field.name,
		};
	}

	// Direct primitive
	let filterType: FilterableField['filterType'];
	if (s.type === 'boolean') filterType = 'boolean';
	else if (s.type === 'integer' || s.type === 'number') filterType = 'number';
	else if (s.type === 'string' && s.format === 'date-time') filterType = 'dateTime';
	else if (s.type === 'string') filterType = 'string';
	else return null;

	return {
		name: field.name,
		displayName,
		filterType,
		odataPath: field.name,
	};
}

/**
 * Generate n8n INodeProperties for the filter UI of a resource.
 *
 * Produces:
 * - One fixedCollection per filterable field (with operator + value sub-fields)
 * - A "customFilter" advanced text field
 *
 * All fields have displayOptions showing them only for the "getList" operation.
 */
export function generateFilterProperties(
	parsedSchema: ParsedSchema,
	resource: string,
): INodeProperties[] {
	const filterableFields = detectFilterableFields(parsedSchema);
	const result: INodeProperties[] = [];

	const getListDisplayOptions = {
		show: {
			resource: [resource],
			operation: ['getList'],
		},
	};

	for (const ff of filterableFields) {
		const prop = buildFilterFieldProperty(ff, getListDisplayOptions);
		if (prop) result.push(prop);
	}

	// Always add a custom filter field for advanced OData expressions
	result.push({
		displayName: 'Custom Filter',
		name: 'customFilter',
		type: 'string',
		default: '',
		description: 'Advanced OData $filter expression (e.g. CustomerID/value eq \'CUST001\'). Applied in addition to any filter fields above.',
		displayOptions: getListDisplayOptions,
	});

	return result;
}

/**
 * Build a fixedCollection INodeProperty for a single filterable field.
 */
function buildFilterFieldProperty(
	ff: FilterableField,
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties | null {
	const values: INodeProperties[] = [];

	// Operator dropdown
	let operators: Array<{ name: string; value: string }>;
	switch (ff.filterType) {
		case 'number':
			operators = NUMERIC_OPERATORS;
			break;
		case 'dateTime':
			operators = DATETIME_OPERATORS;
			break;
		case 'boolean':
			operators = BOOLEAN_OPERATORS;
			break;
		case 'enum':
			operators = ENUM_OPERATORS;
			break;
		default:
			operators = STRING_OPERATORS;
	}

	values.push({
		displayName: 'Operator',
		name: 'operator',
		type: 'options',
		default: operators[0].value,
		options: operators,
	});

	// Value input
	if (ff.filterType === 'enum' && ff.enumValues) {
		values.push({
			displayName: 'Value',
			name: 'value',
			type: 'options',
			default: ff.enumValues[0] ?? '',
			options: ff.enumValues.map((v) => ({ name: v, value: v })),
		});
	} else if (ff.filterType === 'boolean') {
		values.push({
			displayName: 'Value',
			name: 'value',
			type: 'boolean',
			default: false,
		});
	} else if (ff.filterType === 'number') {
		values.push({
			displayName: 'Value',
			name: 'value',
			type: 'number',
			default: 0,
		});
	} else if (ff.filterType === 'dateTime') {
		values.push({
			displayName: 'Value',
			name: 'value',
			type: 'dateTime',
			default: '',
		});
	} else {
		values.push({
			displayName: 'Value',
			name: 'value',
			type: 'string',
			default: '',
		});
	}

	const collectionName = ff.name.charAt(0).toLowerCase() + ff.name.slice(1) + 'Filter';

	return {
		displayName: `${ff.displayName} Filter`,
		name: `${ff.name}Filter`,
		type: 'fixedCollection',
		typeOptions: { multipleValues: false },
		default: {},
		description: `Filter results by ${ff.displayName}`,
		options: [
			{
				displayName: `${ff.displayName} Filter`,
				name: collectionName,
				values,
			},
		],
		displayOptions,
	};
}

/**
 * A single parsed filter entry from node parameters.
 */
export interface FilterEntry {
	/** The OData path for this field (e.g., "CustomerID/value") */
	odataPath: string;
	/** The filter type (for quoting logic) */
	filterType: FilterableField['filterType'];
	/** The OData operator (eq, contains, gt, etc.) */
	operator: string;
	/** The value to filter by */
	value: string | number | boolean;
}

/**
 * Build an OData `$filter` string from an array of filter entries and an optional
 * custom filter expression. Returns undefined if nothing to filter.
 *
 * OData syntax examples:
 *   - Equals string:       CustomerID/value eq 'CUST001'
 *   - Contains string:     contains(CustomerID/value, 'SMITH')
 *   - Starts with string:  startswith(CustomerID/value, 'SMITH')
 *   - Numeric comparison:  OrderTotal/value gt 1000
 *   - DateTime comparison: DocDate/value ge 2024-01-01T00:00:00
 *   - Boolean:             IsActive/value eq true
 *   - Enum equals:         Status eq 'Open'
 */
export function buildODataFilter(
	entries: FilterEntry[],
	customFilter?: string,
): string | undefined {
	const parts: string[] = [];

	for (const entry of entries) {
		const part = buildFilterExpression(entry);
		if (part) parts.push(part);
	}

	if (customFilter && customFilter.trim()) {
		parts.push(`(${customFilter.trim()})`);
	}

	if (parts.length === 0) return undefined;
	return parts.join(' and ');
}

function buildFilterExpression(entry: FilterEntry): string | undefined {
	const { odataPath, filterType, operator, value } = entry;

	if (value === '' || value === null || value === undefined) return undefined;

	const quotedStringValue = (v: string) => `'${String(v).replace(/'/g, "''")}'`;

	if (operator === 'contains') {
		return `contains(${odataPath}, ${quotedStringValue(String(value))})`;
	}
	if (operator === 'startswith') {
		return `startswith(${odataPath}, ${quotedStringValue(String(value))})`;
	}

	// eq, gt, ge, lt, le
	let formattedValue: string;
	if (filterType === 'string' || filterType === 'enum') {
		formattedValue = quotedStringValue(String(value));
	} else if (filterType === 'boolean') {
		formattedValue = value ? 'true' : 'false';
	} else {
		// number, dateTime - no quoting
		formattedValue = String(value);
	}

	return `${odataPath} ${operator} ${formattedValue}`;
}
