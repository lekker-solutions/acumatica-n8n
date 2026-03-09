# PRD: Dynamic Form Field Generation for n8n-nodes-acumatica

## Introduction

Transform n8n-nodes-acumatica from a generic JSON-based integration to a professional form-based experience. Users currently must use Code/Set nodes to prepare JSON payloads before calling Acumatica nodes. This PRD outlines generating dynamic form fields from Swagger/OpenAPI schemas at build time, allowing direct data entry similar to professional n8n integrations (Salesforce, HubSpot).

**Current State:**
- Users select Resource (e.g., SalesOrder) and Operation (e.g., upsert)
- All data must come from previous nodes as JSON
- No visibility into available fields or required structure
- High error rate due to malformed JSON

**Target State:**
- Users select Resource and Operation
- n8n UI displays relevant form fields dynamically
- Support for nested objects via `fixedCollection`
- Resource-specific filter fields for queries
- Zero JSON required for standard operations

## Goals

- Generate n8n property definitions from OpenAPI schemas at build time
- Support all resources and operations comprehensively
- Handle complex nested objects using n8n's `fixedCollection` type
- Create resource-specific filter UI fields for common query patterns
- Eliminate JSON input requirement (breaking change, v2.0.0)
- Reduce user errors and improve discoverability
- Maintain OAuth2 authentication and OData query support

## User Stories

### US-001: Create OpenAPI-to-n8n type mapping utility
**Description:** As a developer, I need a utility to map OpenAPI schema types to n8n property types so fields can be generated correctly.

**Acceptance Criteria:**
- [x] Create `src/generators/TypeMapper.ts` with mapping logic
- [x] Map OpenAPI types to n8n types: string→string, boolean→boolean, integer/number→number, object→collection, array→fixedCollection
- [x] Handle `$ref` references to component schemas
- [x] Handle Acumatica-specific types: StringValue, BooleanValue, DecimalValue, DateTimeValue
- [x] Export `mapSchemaToN8nProperty(schema: OpenAPIV3.SchemaObject): INodeProperties` function
- [x] Typecheck passes

### US-002: Create schema parser for extracting entity fields
**Description:** As a developer, I need to parse OpenAPI component schemas to extract all fields for a resource so I can generate form inputs.

**Acceptance Criteria:**
- [x] Create `src/generators/SchemaParser.ts`
- [x] Parse `components.schemas` section from swagger.json
- [x] Handle `allOf` composition (e.g., SalesOrder extends Entity)
- [x] Extract properties with types, descriptions, and required fields
- [x] Handle nested objects and arrays
- [x] Export `parseResourceSchema(resourceName: string, openApiDoc: object): ParsedSchema` function
- [x] Typecheck passes

### US-003: Generate field properties for simple types
**Description:** As a developer, I need to generate n8n field definitions for simple types (string, number, boolean) so users can input basic data.

**Acceptance Criteria:**
- [x] Create `src/generators/FieldGenerator.ts`
- [x] Generate string fields with displayName from property name (e.g., "CustomerID" → "Customer ID")
- [x] Generate number fields for DecimalValue, integer types
- [x] Generate boolean fields for BooleanValue types
- [x] Add field descriptions from OpenAPI schema descriptions
- [x] Set `displayOptions` to show fields only when specific resource+operation selected
- [x] Generate `default` values from schema if present
- [x] Typecheck passes

### US-004: Generate fixedCollection for nested objects
**Description:** As a developer, I need to generate n8n `fixedCollection` properties for nested objects like SalesOrder.BillToAddress so users can edit structured data.

**Acceptance Criteria:**
- [x] Detect nested object properties (type: object, not $ref to value types)
- [x] Generate `fixedCollection` with `typeOptions.multipleValues: false`
- [x] Recursively generate fields for nested object properties
- [x] Support 3+ levels of nesting
- [x] Add proper `displayOptions` to show only when parent resource+operation selected
- [x] Typecheck passes

### US-005: Generate fixedCollection for arrays
**Description:** As a developer, I need to generate n8n `fixedCollection` with multiple values for arrays like SalesOrder.Details so users can add multiple line items.

**Acceptance Criteria:**
- [x] Detect array properties (type: array)
- [x] Generate `fixedCollection` with `typeOptions.multipleValues: true`
- [x] Use array item schema to generate fields for each element
- [x] Support arrays of objects (most common) and arrays of primitives
- [x] Add "Add Item" button behavior via n8n conventions
- [x] Typecheck passes

### US-006: Generate resource-specific filter fields
**Description:** As a user, I want dedicated UI fields for common filters when doing getList operations so I can query data without writing OData syntax.

**Acceptance Criteria:**
- [x] Create `src/generators/FilterGenerator.ts`
- [x] For each resource, identify commonly filterable fields (CustomerID, OrderNbr, Date, Status, etc.)
- [x] Generate filter fields shown only when operation is "getList"
- [x] Include operators: equals, contains, greater than, less than, between (for dates/numbers)
- [x] Generate `$filter` OData string from selected filter values
- [x] Maintain support for custom `$filter` input field for advanced users
- [x] Typecheck passes

### US-007: Create build-time field generation script
**Description:** As a developer, I need a build script that generates all field properties from swagger.json so the node has static properties at runtime.

**Acceptance Criteria:**
- [x] Create `scripts/generate-fields.ts`
- [x] Read swagger.json for each endpoint version (23.200.001, 24.200.001, 25.200.001)
- [x] For each resource (tag), generate full field definitions for all operations
- [x] Output to `src/nodes/ACM_Default_XX/generated-properties.ts` as exportable const
- [x] Script fails build if swagger.json is invalid or parsing errors occur
- [x] Add to package.json: `"prebuild": "tsx scripts/generate-fields.ts"`
- [x] Typecheck passes

### US-008: Integrate generated properties into node definition
**Description:** As a developer, I need to replace the current parser-based properties with generated properties so users see form fields.

**Acceptance Criteria:**
- [x] Update `ACM_Default_23_200_001.node.ts` to import from `generated-properties.ts`
- [x] Remove `N8NPropertiesBuilder` usage
- [x] Replace `properties: properties` with `properties: generatedProperties`
- [x] Verify resource and operation dropdowns still work
- [x] Verify fields appear/disappear based on displayOptions
- [x] Typecheck passes

### US-009: Update execute function to use typed parameters
**Description:** As a developer, I need to update the node's execute function to read typed parameters instead of expecting JSON input so the new fields work correctly.

**Acceptance Criteria:**
- [x] Remove fallback to `items[i].json` for body data
- [x] Build request body from typed node parameters (e.g., `this.getNodeParameter('CustomerID', i)`)
- [x] Handle nested objects by reading fixedCollection values
- [x] Handle arrays by reading fixedCollection with multipleValues
- [x] Maintain support for `id` parameter and resource-specific query params
- [x] Remove special `_filter`, `_top`, `_select` input item support (use generated filter fields instead)
- [x] Typecheck passes

### US-010: Generate proper field display names and descriptions
**Description:** As a user, I want field labels that are human-readable and helpful descriptions so I know what to enter.

**Acceptance Criteria:**
- [x] Convert camelCase/PascalCase to Title Case (e.g., "CustomerID" → "Customer ID", "orderNbr" → "Order Nbr")
- [x] Use OpenAPI schema description as field description if present
- [x] For fields without descriptions, add generic helpful text (e.g., "CustomerID" → "The unique identifier for the customer")
- [x] Mark required fields with `required: true` based on OpenAPI schema
- [x] Typecheck passes

### US-011: Handle Acumatica value wrapper types
**Description:** As a developer, I need to handle Acumatica's value wrapper types (StringValue, DecimalValue, etc.) so API requests match expected format.

**Acceptance Criteria:**
- [x] Detect when schema uses `$ref: "#/components/schemas/StringValue"` pattern
- [x] Generate simple input fields (not nested objects) for value wrappers
- [x] In execute function, wrap simple values in correct format: `{ value: "inputValue" }`
- [x] Handle all wrapper types: StringValue, BooleanValue, DecimalValue, DateTimeValue, IntValue
- [x] Typecheck passes

### US-012: Update version to 2.0.0 and document breaking changes
**Description:** As a maintainer, I need to version this as a major release and document migration steps so users understand the breaking changes.

**Acceptance Criteria:**
- [x] Update `package.json` version to `2.0.0`
- [x] Create `MIGRATION.md` documenting changes from 1.x
- [x] Document that JSON input via previous nodes is no longer supported
- [x] Provide examples of migrating common patterns (Code node → form fields)
- [x] Update README.md with new usage examples showing form-based approach
- [x] Add deprecation notice if keeping old nodes available temporarily
- [x] Typecheck passes

### US-013: Add field validation and constraints
**Description:** As a user, I want field validation that prevents invalid input so I catch errors before submitting to Acumatica.

**Acceptance Criteria:**
- [x] Apply `required: true` to required fields per OpenAPI schema
- [x] Add `type: 'number'` validation for numeric fields
- [x] Add date pickers for DateTimeValue fields
- [x] Add `typeOptions.minValue` and `maxValue` for constrained numbers
- [x] Add `typeOptions.maxLength` for string fields with maxLength in schema
- [x] Generate enum dropdowns for fields with fixed value sets
- [x] Typecheck passes

### US-014: Optimize displayOptions for performance
**Description:** As a developer, I need efficient displayOptions so the UI doesn't lag when switching resources/operations.

**Acceptance Criteria:**
- [x] Use `displayOptions.show` with exact matches: `{ resource: ['SalesOrder'], operation: ['upsert'] }`
- [x] Avoid regex or complex conditionals in displayOptions
- [x] Group related fields under sections using `type: 'collection'` where appropriate
- [x] Lazy-load field definitions (only active resource fields in memory)
- [x] Test UI responsiveness with largest resources (SalesOrder, Invoice)
- [x] Typecheck passes

### US-015: Test field generation with key resources
**Description:** As a QA engineer, I need to verify field generation works correctly for critical Acumatica resources so users can accomplish common tasks.

**Acceptance Criteria:**
- [x] Test SalesOrder: verify Details array fixedCollection with line items
- [x] Test Customer: verify nested BillToAddress object fields
- [x] Test Invoice: verify all simple fields and nested objects
- [x] Test getList with generated filters for SalesOrder (filter by CustomerID, Date range)
- [x] Test upsert operation populates correct request body structure
- [x] Verify all generated fields have proper displayNames and descriptions
- [x] Build succeeds without errors
- [x] Typecheck passes

### US-016: Create rollback strategy and testing plan
**Description:** As a maintainer, I need a rollback plan and testing checklist so we can safely deploy v2.0.0.

**Acceptance Criteria:**
- [x] Document how to pin to v1.x for users who can't migrate immediately
- [x] Create test workflow file (`.n8n/workflows/test-v2.json`) with examples of each operation type
- [x] Test in local n8n instance before publishing
- [x] Verify OAuth2 authentication still works
- [x] Verify all HTTP methods (GET, PUT, POST, DELETE) work correctly
- [x] Document known limitations (if any) in README
- [x] Typecheck passes

## Non-Goals

- No runtime schema parsing (build time only)
- No support for custom/ad-hoc Acumatica endpoints outside swagger.json
- No backward compatibility with v1.x JSON input approach
- No GUI for editing swagger.json or customizing field generation
- No automatic schema updates (users must rebuild after Acumatica upgrades)
- No field-level permissions or conditional logic beyond displayOptions
- No client-side field dependencies (e.g., "show field B only if field A is filled")
- No custom validation beyond OpenAPI schema constraints

## Technical Considerations

### Build-Time Generation Strategy
- Swagger.json files are 3MB+ (too large for runtime parsing repeatedly)
- Generate all properties once during `npm run build`
- Output TypeScript files with exported constants
- Allows tree-shaking and bundler optimization

### n8n Property Types Reference
- `string` - Text input
- `number` - Numeric input
- `boolean` - Checkbox/toggle
- `dateTime` - Date/time picker
- `options` - Dropdown (for enums)
- `collection` - Group of fields (for objects)
- `fixedCollection` - Array of field groups (for arrays/multiple values)

### Acumatica Value Wrapper Pattern
Acumatica wraps primitive values in objects:
```json
{
  "CustomerID": { "value": "CUST001" },
  "OrderTotal": { "value": 1500.00 }
}
```
Execute function must transform form inputs into this format.

### Display Options Pattern
Each field needs conditional display:
```typescript
displayOptions: {
  show: {
    resource: ['SalesOrder'],
    operation: ['upsert', 'create']
  }
}
```

### Handling Large Schemas
SalesOrder has 50+ fields. Consider:
- Grouping fields by category (header, details, financial, etc.)
- Using `type: 'collection'` for logical sections
- Marking commonly-used fields vs advanced fields

### Reusing Existing Parsers
- `AcumaticaResourceParser` - Keep for resource dropdown generation
- `AcumaticaOperationParser` - Keep for operation dropdown generation
- Add new: `AcumaticaFieldGenerator` - For field property generation

### Migration Path
Users upgrading from 1.x will see:
1. npm install updates to 2.0.0
2. Existing workflows show deprecated node warning
3. User must manually reconfigure nodes with form fields
4. Remove upstream Code/Set nodes that prepared JSON
5. Test and save workflow

### Testing in Development
```bash
# Generate fields from swagger
npm run build

# Link to local n8n for testing
npm link
cd ~/.n8n/nodes
npm link n8n-nodes-acumatica

# Restart n8n
n8n start
```

## Success Metrics

- Zero JSON input required for standard CRUD operations
- 90%+ of common Acumatica operations achievable via form fields alone
- Reduced user error rate (measurable via support tickets/issues)
- Positive user feedback on discoverability and ease of use
- Build time increase < 30 seconds even with 3MB swagger files
- Node loads in n8n UI within 2 seconds of installation

## Dependencies

- `@devlikeapro/n8n-openapi-node` - May still use for base parsers
- `openapi-types` - Already installed, use for TypeScript types
- `tsx` or `ts-node` - For running build scripts
- n8n version compatibility: maintain support for n8n ^1.120.4

## Timeline Estimate

This is a breaking change affecting core node functionality. Each story is sized for one iteration, but some require sequential completion (e.g., US-001, US-002 must complete before US-003, US-004).

**Critical path:** US-001 → US-002 → US-003 → US-004 → US-005 → US-007 → US-008 → US-009 → US-011 → US-015

## Appendix: Example Generated Field

For `SalesOrder.CustomerID` (StringValue):

```typescript
{
  displayName: 'Customer ID',
  name: 'CustomerID',
  type: 'string',
  required: true,
  default: '',
  description: 'The unique identifier for the customer',
  displayOptions: {
    show: {
      resource: ['SalesOrder'],
      operation: ['create', 'upsert']
    }
  }
}
```

For `SalesOrder.Details` (array of SalesOrderDetail):

```typescript
{
  displayName: 'Order Details',
  name: 'Details',
  type: 'fixedCollection',
  typeOptions: {
    multipleValues: true
  },
  default: {},
  options: [
    {
      displayName: 'Detail',
      name: 'detail',
      values: [
        {
          displayName: 'Inventory ID',
          name: 'InventoryID',
          type: 'string',
          default: ''
        },
        {
          displayName: 'Quantity',
          name: 'Quantity',
          type: 'number',
          default: 1
        }
        // ... more fields
      ]
    }
  ],
  displayOptions: {
    show: {
      resource: ['SalesOrder'],
      operation: ['create', 'upsert']
    }
  }
}
```
