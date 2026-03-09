/**
 * US-015: Test field generation with key resources
 *
 * Verifies that field generation works correctly for critical Acumatica resources.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { OpenAPIV3 } from 'openapi-types';
import type { INodeProperties } from 'n8n-workflow';

import { parseResourceSchema } from '../src/generators/SchemaParser.js';
import {
	generateFieldProperties,
	isSimpleField,
	isObjectField,
	isArrayField,
	toDisplayName,
} from '../src/generators/FieldGenerator.js';
import {
	generateFilterProperties,
	buildODataFilter,
	detectFilterableFields,
} from '../src/generators/FilterGenerator.js';

// ---------------------------------------------------------------------------
// Load swagger.json once for all tests
// ---------------------------------------------------------------------------
const swaggerPath = path.join(
	import.meta.dirname ?? __dirname,
	'../src/nodes/ACM_Default_23_200_001/swagger.json',
);
const openApiDoc = JSON.parse(fs.readFileSync(swaggerPath, 'utf-8')) as OpenAPIV3.Document;

// ---------------------------------------------------------------------------
// Helper utilities
// ---------------------------------------------------------------------------
function findProp(props: INodeProperties[], name: string): INodeProperties | undefined {
	return props.find((p) => p.name === name);
}

// ---------------------------------------------------------------------------
// toDisplayName utility tests
// ---------------------------------------------------------------------------
describe('toDisplayName utility', () => {
	test('converts CustomerID to Customer ID', () => {
		assert.equal(toDisplayName('CustomerID'), 'Customer ID');
	});

	test('converts OrderNbr to Order Nbr', () => {
		assert.equal(toDisplayName('OrderNbr'), 'Order Nbr');
	});

	test('converts BillToAddress to Bill To Address', () => {
		assert.equal(toDisplayName('BillToAddress'), 'Bill To Address');
	});

	test('converts shipToAddressOverride to Ship To Address Override', () => {
		assert.equal(toDisplayName('shipToAddressOverride'), 'Ship To Address Override');
	});
});

// ---------------------------------------------------------------------------
// SalesOrder tests
// ---------------------------------------------------------------------------
describe('SalesOrder field generation', () => {
	const soSchema = parseResourceSchema('SalesOrder', openApiDoc);
	const soProps = generateFieldProperties(soSchema, 'SalesOrder', ['upsert', 'create']);

	test('SalesOrder schema parses at least 30 fields', () => {
		assert.ok(soSchema.fields.length >= 30, `Expected ≥30 fields, got ${soSchema.fields.length}`);
	});

	test('SalesOrder has Details field as an array type', () => {
		const detailsField = soSchema.fields.find((f) => f.name === 'Details');
		assert.ok(detailsField, 'Details field should exist in SalesOrder schema');
		assert.ok(isArrayField(detailsField!), 'Details should be an array field');
	});

	test('SalesOrder Details generates fixedCollection with multipleValues: true', () => {
		const detailsProp = findProp(soProps, 'Details');
		assert.ok(detailsProp, 'Details property should be generated');
		assert.equal(detailsProp!.type, 'fixedCollection');
		assert.equal((detailsProp as any).typeOptions?.multipleValues, true);
	});

	test('SalesOrder Details fixedCollection has child fields (line items)', () => {
		const detailsProp = findProp(soProps, 'Details') as any;
		const childValues = detailsProp?.options?.[0]?.values ?? [];
		assert.ok(childValues.length >= 5, `Expected ≥5 line item fields, got ${childValues.length}`);
	});

	test('SalesOrder Details line items have displayName and description', () => {
		const detailsProp = findProp(soProps, 'Details') as any;
		const childValues: INodeProperties[] = detailsProp?.options?.[0]?.values ?? [];
		// Only check simple fields (string/number/boolean/dateTime/options) - nested fixedCollections may not have descriptions
		const simpleChildValues = childValues.filter((f) =>
			['string', 'number', 'boolean', 'dateTime', 'options'].includes(f.type as string),
		);
		assert.ok(simpleChildValues.length >= 5, `Expected ≥5 simple line item fields, got ${simpleChildValues.length}`);
		for (const field of simpleChildValues) {
			assert.ok(field.displayName, `Field "${field.name}" missing displayName`);
			assert.ok(field.description, `Field "${field.name}" missing description`);
		}
	});

	test('SalesOrder upsert fields have correct displayOptions', () => {
		const nonDropdownProps = soProps.filter((p) => p.displayOptions);
		assert.ok(nonDropdownProps.length > 0);
		for (const prop of nonDropdownProps) {
			const show = prop.displayOptions?.show as Record<string, string[]>;
			assert.ok(
				show?.resource?.includes('SalesOrder'),
				`Prop "${prop.name}" should show for SalesOrder`,
			);
		}
	});

	test('SalesOrder generates some simple fields', () => {
		const simpleFields = soSchema.fields.filter((f) => isSimpleField(f, openApiDoc));
		assert.ok(simpleFields.length >= 10, `Expected ≥10 simple fields, got ${simpleFields.length}`);
	});
});

// ---------------------------------------------------------------------------
// Customer tests
// ---------------------------------------------------------------------------
describe('Customer field generation', () => {
	const custSchema = parseResourceSchema('Customer', openApiDoc);
	const custProps = generateFieldProperties(custSchema, 'Customer', ['upsert']);

	test('Customer schema parses at least 40 fields', () => {
		assert.ok(custSchema.fields.length >= 40, `Expected ≥40 fields, got ${custSchema.fields.length}`);
	});

	test('Customer has nested object fields (BillingContact)', () => {
		const billingContactField = custSchema.fields.find((f) => f.name === 'BillingContact');
		assert.ok(billingContactField, 'BillingContact field should exist');
		assert.ok(isObjectField(billingContactField!, openApiDoc), 'BillingContact should be an object field');
	});

	test('Customer BillingContact generates fixedCollection with multipleValues: false', () => {
		const billingContactProp = findProp(custProps, 'BillingContact');
		assert.ok(billingContactProp, 'BillingContact property should be generated');
		assert.equal(billingContactProp!.type, 'fixedCollection');
		assert.equal((billingContactProp as any).typeOptions?.multipleValues, false);
	});

	test('Customer BillingContact nested fields have displayName and description', () => {
		const billingContactProp = findProp(custProps, 'BillingContact') as any;
		const childValues: INodeProperties[] = billingContactProp?.options?.[0]?.values ?? [];
		assert.ok(childValues.length >= 1, 'BillingContact should have nested fields');
		// Only check simple fields - nested fixedCollections (arrays/objects) may not have descriptions
		const simpleChildren = childValues.filter((f) =>
			['string', 'number', 'boolean', 'dateTime', 'options'].includes(f.type as string),
		);
		assert.ok(simpleChildren.length >= 1, 'BillingContact should have simple nested fields');
		for (const field of simpleChildren) {
			assert.ok(field.displayName, `Nested field "${field.name}" missing displayName`);
			assert.ok(field.description, `Nested field "${field.name}" missing description`);
		}
	});

	test('Customer has array fields (e.g. Contacts)', () => {
		const contactsField = custSchema.fields.find((f) => f.name === 'Contacts');
		assert.ok(contactsField, 'Contacts field should exist');
		assert.ok(isArrayField(contactsField!), 'Contacts should be an array field');
	});

	test('Customer Contacts generates fixedCollection with multipleValues: true', () => {
		const contactsProp = findProp(custProps, 'Contacts');
		assert.ok(contactsProp, 'Contacts property should be generated');
		assert.equal(contactsProp!.type, 'fixedCollection');
		assert.equal((contactsProp as any).typeOptions?.multipleValues, true);
	});

	test('Customer simple fields have displayName and description', () => {
		const simpleFieldProps = custProps.filter((p) => p.type === 'string' || p.type === 'number' || p.type === 'boolean' || p.type === 'dateTime');
		assert.ok(simpleFieldProps.length >= 10, `Expected ≥10 simple field props, got ${simpleFieldProps.length}`);
		for (const prop of simpleFieldProps) {
			assert.ok(prop.displayName, `Field "${prop.name}" missing displayName`);
			assert.ok(prop.description, `Field "${prop.name}" missing description`);
		}
	});
});

// ---------------------------------------------------------------------------
// Invoice tests
// ---------------------------------------------------------------------------
describe('Invoice field generation', () => {
	const invSchema = parseResourceSchema('Invoice', openApiDoc);
	const invProps = generateFieldProperties(invSchema, 'Invoice', ['upsert', 'create']);

	test('Invoice schema parses at least 20 fields', () => {
		assert.ok(invSchema.fields.length >= 20, `Expected ≥20 fields, got ${invSchema.fields.length}`);
	});

	test('Invoice generates at least 20 properties', () => {
		assert.ok(invProps.length >= 20, `Expected ≥20 properties, got ${invProps.length}`);
	});

	test('Invoice has Details as fixedCollection with multipleValues: true', () => {
		const detailsProp = findProp(invProps, 'Details');
		assert.ok(detailsProp, 'Invoice Details property should exist');
		assert.equal(detailsProp!.type, 'fixedCollection');
		assert.equal((detailsProp as any).typeOptions?.multipleValues, true);
	});

	test('Invoice has BillToContact as fixedCollection with multipleValues: false', () => {
		const billToContactProp = findProp(invProps, 'BillToContact');
		assert.ok(billToContactProp, 'Invoice BillToContact property should exist');
		assert.equal(billToContactProp!.type, 'fixedCollection');
		assert.equal((billToContactProp as any).typeOptions?.multipleValues, false);
	});

	test('Invoice has simple fields', () => {
		const simpleCount = invSchema.fields.filter((f) => isSimpleField(f, openApiDoc)).length;
		assert.ok(simpleCount >= 10, `Expected ≥10 simple fields, got ${simpleCount}`);
	});

	test('Invoice all generated fields have correct displayOptions', () => {
		const propsWithDisplay = invProps.filter((p) => p.displayOptions);
		for (const prop of propsWithDisplay) {
			const show = prop.displayOptions?.show as Record<string, string[]>;
			assert.ok(show?.resource?.includes('Invoice'), `"${prop.name}" should show for Invoice`);
		}
	});
});

// ---------------------------------------------------------------------------
// SalesOrder getList filter tests
// ---------------------------------------------------------------------------
describe('SalesOrder getList filters', () => {
	const soSchema = parseResourceSchema('SalesOrder', openApiDoc);
	const soFilters = generateFilterProperties(soSchema, 'SalesOrder');

	test('SalesOrder has filter properties generated', () => {
		assert.ok(soFilters.length >= 5, `Expected ≥5 filter props, got ${soFilters.length}`);
	});

	test('SalesOrder CustomerID filter is generated', () => {
		const custFilter = findProp(soFilters, 'CustomerIDFilter');
		assert.ok(custFilter, 'CustomerIDFilter should exist');
		assert.equal(custFilter!.type, 'fixedCollection');
	});

	test('SalesOrder filter fields show only for getList operation', () => {
		for (const prop of soFilters) {
			const show = prop.displayOptions?.show as Record<string, string[]>;
			assert.deepEqual(
				show?.operation,
				['getList'],
				`Filter "${prop.name}" should show only for getList`,
			);
			assert.ok(
				show?.resource?.includes('SalesOrder'),
				`Filter "${prop.name}" should show for SalesOrder`,
			);
		}
	});

	test('SalesOrder has customFilter field for advanced OData expressions', () => {
		const customFilter = findProp(soFilters, 'customFilter');
		assert.ok(customFilter, 'customFilter should exist');
		assert.equal(customFilter!.type, 'string');
	});

	test('SalesOrder has date-type filter fields', () => {
		const filterableFields = detectFilterableFields(soSchema);
		const dateFields = filterableFields.filter((f) => f.filterType === 'dateTime');
		assert.ok(dateFields.length >= 1, `Expected ≥1 dateTime filter fields, got ${dateFields.length}`);
	});

	test('SalesOrder filterable fields include CustomerID as string type', () => {
		const filterableFields = detectFilterableFields(soSchema);
		const custIdFilter = filterableFields.find((f) => f.name === 'CustomerID');
		assert.ok(custIdFilter, 'CustomerID should be filterable');
		assert.equal(custIdFilter!.filterType, 'string');
		assert.equal(custIdFilter!.odataPath, 'CustomerID/value');
	});
});

// ---------------------------------------------------------------------------
// OData filter builder tests
// ---------------------------------------------------------------------------
describe('buildODataFilter', () => {
	test('returns undefined for empty input', () => {
		assert.equal(buildODataFilter([]), undefined);
	});

	test('eq string filter produces correct OData', () => {
		const entries = [
			{
				odataPath: 'CustomerID/value',
				filterType: 'string' as const,
				operator: 'eq',
				value: 'CUST001',
			},
		];
		assert.equal(buildODataFilter(entries), "CustomerID/value eq 'CUST001'");
	});

	test('contains filter produces correct OData', () => {
		const entries = [
			{
				odataPath: 'CustomerID/value',
				filterType: 'string' as const,
				operator: 'contains',
				value: 'SMITH',
			},
		];
		assert.equal(buildODataFilter(entries), "contains(CustomerID/value, 'SMITH')");
	});

	test('gt number filter produces correct OData', () => {
		const entries = [
			{
				odataPath: 'OrderTotal/value',
				filterType: 'number' as const,
				operator: 'gt',
				value: 1000,
			},
		];
		assert.equal(buildODataFilter(entries), 'OrderTotal/value gt 1000');
	});

	test('combines multiple filters with and', () => {
		const entries = [
			{
				odataPath: 'CustomerID/value',
				filterType: 'string' as const,
				operator: 'eq',
				value: 'CUST001',
			},
			{
				odataPath: 'OrderTotal/value',
				filterType: 'number' as const,
				operator: 'gt',
				value: 500,
			},
		];
		assert.equal(buildODataFilter(entries), "CustomerID/value eq 'CUST001' and OrderTotal/value gt 500");
	});

	test('customFilter is appended with parentheses', () => {
		assert.equal(
			buildODataFilter([], 'Status eq \'Open\''),
			"(Status eq 'Open')",
		);
	});

	test('skips empty string values', () => {
		const entries = [
			{
				odataPath: 'CustomerID/value',
				filterType: 'string' as const,
				operator: 'eq',
				value: '',
			},
		];
		assert.equal(buildODataFilter(entries), undefined);
	});

	test('date filter uses ge operator without quoting', () => {
		const entries = [
			{
				odataPath: 'DocDate/value',
				filterType: 'dateTime' as const,
				operator: 'ge',
				value: '2024-01-01T00:00:00',
			},
		];
		assert.equal(buildODataFilter(entries), 'DocDate/value ge 2024-01-01T00:00:00');
	});
});

// ---------------------------------------------------------------------------
// upsert request body structure tests (via wrapAcumaticaValues logic)
// ---------------------------------------------------------------------------
describe('Field display names and descriptions', () => {
	test('All generated Customer simple fields have non-empty displayName', () => {
		const custSchema = parseResourceSchema('Customer', openApiDoc);
		const custProps = generateFieldProperties(custSchema, 'Customer', ['upsert']);
		const simpleProps = custProps.filter((p) =>
			['string', 'number', 'boolean', 'dateTime', 'options'].includes(p.type as string),
		);
		for (const prop of simpleProps) {
			assert.ok(prop.displayName && prop.displayName.length > 0, `"${prop.name}" has empty displayName`);
		}
	});

	test('All generated SalesOrder simple fields have non-empty description', () => {
		const soSchema = parseResourceSchema('SalesOrder', openApiDoc);
		const soProps = generateFieldProperties(soSchema, 'SalesOrder', ['upsert']);
		const simpleProps = soProps.filter((p) =>
			['string', 'number', 'boolean', 'dateTime', 'options'].includes(p.type as string),
		);
		for (const prop of simpleProps) {
			assert.ok(prop.description && prop.description.length > 0, `"${prop.name}" has empty description`);
		}
	});

	test('toDisplayName produces human-readable labels for known fields', () => {
		assert.equal(toDisplayName('CustomerID'), 'Customer ID');
		assert.equal(toDisplayName('OrderNbr'), 'Order Nbr');
		assert.equal(toDisplayName('LastModifiedDateTime'), 'Last Modified Date Time');
	});

	test('Required fields are marked with required: true', () => {
		// Use any schema with required fields
		const soSchema = parseResourceSchema('SalesOrder', openApiDoc);
		const requiredFields = soSchema.fields.filter((f) => f.required);
		if (requiredFields.length > 0) {
			const soProps = generateFieldProperties(soSchema, 'SalesOrder', ['upsert']);
			for (const reqField of requiredFields) {
				const prop = findProp(soProps, reqField.name);
				if (prop && (prop.type === 'string' || prop.type === 'number' || prop.type === 'boolean')) {
					assert.equal(prop.required, true, `"${reqField.name}" should have required: true`);
				}
			}
		}
	});
});
