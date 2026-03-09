import { OpenAPIV3 } from 'openapi-types';

/**
 * A single parsed field from an OpenAPI schema.
 */
export interface ParsedField {
	/** The property name as it appears in the schema (e.g., "CustomerID") */
	name: string;
	/**
	 * The raw schema or reference for this field.
	 * May be a $ref (e.g., StringValue, nested object), a direct SchemaObject, etc.
	 */
	schema: OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject;
	/** Whether this field is required per the schema */
	required: boolean;
	/** Description from the schema, if present */
	description?: string;
}

/**
 * The result of parsing a resource's OpenAPI schema.
 */
export interface ParsedSchema {
	/** The resource name (e.g., "SalesOrder") */
	name: string;
	/** All fields extracted from the schema, including inherited fields */
	fields: ParsedField[];
	/** The full OpenAPI document, for resolving $ref later */
	openApiDoc: OpenAPIV3.Document;
}

/**
 * Resolve a $ref string to the referenced SchemaObject in the document.
 * Only supports local references: "#/components/schemas/..."
 */
export function resolveRef(
	ref: string,
	openApiDoc: OpenAPIV3.Document,
): OpenAPIV3.SchemaObject | null {
	if (!ref.startsWith('#/components/schemas/')) {
		return null;
	}
	const name = ref.slice('#/components/schemas/'.length);
	const schemas = openApiDoc.components?.schemas;
	if (!schemas) return null;
	const schema = schemas[name];
	if (!schema) return null;
	// schema may itself be a ReferenceObject - follow one level
	if ('$ref' in schema) {
		return resolveRef((schema as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
	}
	return schema as OpenAPIV3.SchemaObject;
}

/**
 * Extract properties from a single SchemaObject.
 * Does NOT recurse into allOf — use mergeAllOf for that.
 */
function extractDirectProperties(
	schema: OpenAPIV3.SchemaObject,
): { properties: Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject>; required: string[] } {
	return {
		properties: (schema.properties as Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject>) ?? {},
		required: schema.required ?? [],
	};
}

/**
 * Merge allOf entries into a flat set of properties and required fields.
 * Resolves $ref entries in allOf using the OpenAPI document.
 */
function mergeAllOf(
	allOf: (OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject)[],
	openApiDoc: OpenAPIV3.Document,
): { properties: Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject>; required: string[] } {
	const mergedProperties: Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject> = {};
	const mergedRequired: string[] = [];

	for (const entry of allOf) {
		let schema: OpenAPIV3.SchemaObject | null;

		if ('$ref' in entry) {
			schema = resolveRef(entry.$ref, openApiDoc);
		} else {
			schema = entry as OpenAPIV3.SchemaObject;
		}

		if (!schema) continue;

		// Recurse if this entry also has allOf
		if (schema.allOf) {
			const nested = mergeAllOf(schema.allOf as (OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject)[], openApiDoc);
			Object.assign(mergedProperties, nested.properties);
			mergedRequired.push(...nested.required);
		} else {
			const { properties, required } = extractDirectProperties(schema);
			Object.assign(mergedProperties, properties);
			mergedRequired.push(...required);
		}
	}

	return { properties: mergedProperties, required: mergedRequired };
}

/**
 * Parse the OpenAPI schema for a given resource name and return its fields.
 *
 * Handles:
 * - allOf composition (e.g., SalesOrder extends Entity)
 * - Direct properties
 * - Nested objects via $ref
 * - Arrays
 *
 * Fields from base types (Entity) like id, rowNumber, note, custom, error, files, _links
 * are excluded since they are framework fields, not user-facing fields.
 */
const EXCLUDED_FIELDS = new Set(['id', 'rowNumber', 'note', 'custom', 'error', 'files', '_links']);

export function parseResourceSchema(
	resourceName: string,
	openApiDoc: OpenAPIV3.Document,
): ParsedSchema {
	const schemas = openApiDoc.components?.schemas;
	if (!schemas) {
		throw new Error(`No components.schemas found in OpenAPI document`);
	}

	const rawSchema = schemas[resourceName];
	if (!rawSchema) {
		throw new Error(`Schema not found for resource: ${resourceName}`);
	}

	let properties: Record<string, OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject> = {};
	let requiredFields: string[] = [];

	if ('$ref' in rawSchema) {
		const resolved = resolveRef((rawSchema as OpenAPIV3.ReferenceObject).$ref, openApiDoc);
		if (resolved) {
			const result = mergeAllOf(resolved.allOf ?? [], openApiDoc);
			if (resolved.allOf) {
				properties = result.properties;
				requiredFields = result.required;
			} else {
				const direct = extractDirectProperties(resolved);
				properties = direct.properties;
				requiredFields = direct.required;
			}
		}
	} else {
		const schema = rawSchema as OpenAPIV3.SchemaObject;
		if (schema.allOf) {
			const result = mergeAllOf(schema.allOf as (OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject)[], openApiDoc);
			properties = result.properties;
			requiredFields = result.required;
		} else {
			const direct = extractDirectProperties(schema);
			properties = direct.properties;
			requiredFields = direct.required;
		}
	}

	const requiredSet = new Set(requiredFields);

	const fields: ParsedField[] = Object.entries(properties)
		.filter(([name]) => !EXCLUDED_FIELDS.has(name))
		.map(([name, fieldSchema]) => {
			// Extract description from schema if it's not a $ref
			let description: string | undefined;
			if (!('$ref' in fieldSchema) && (fieldSchema as OpenAPIV3.SchemaObject).description) {
				description = (fieldSchema as OpenAPIV3.SchemaObject).description;
			}

			return {
				name,
				schema: fieldSchema,
				required: requiredSet.has(name),
				description,
			};
		});

	return {
		name: resourceName,
		fields,
		openApiDoc,
	};
}
