# Migration Guide: n8n-nodes-acumatica → n8n-nodes-acumatica-forms

## Overview

`n8n-nodes-acumatica-forms` (v2.0.0) is an enhanced fork that replaces JSON-based input with dynamic form fields generated from the Acumatica OpenAPI schema. Users migrating from the original `n8n-nodes-acumatica` package must reconfigure existing workflows.

## What Changed

### JSON input is no longer supported

Previously, you had to prepare a JSON payload in a Code or Set node before calling the Acumatica node:

**Before (n8n-nodes-acumatica):**
```
[Code Node] → build JSON body → [Acumatica Node (operation: upsert)]
```

**After (n8n-nodes-acumatica-forms):**
```
[Acumatica Node (resource: SalesOrder, operation: upsert, fields: ...)]
```

### Form fields replace JSON input

All resource fields are now displayed directly in the node UI. Select a Resource and Operation to see the relevant input fields.

### Filter fields replace `_filter` / `_top` / `_select` inputs

OData query parameters are now generated from dedicated filter fields in the UI (shown when operation is `getList`). An advanced "Custom Filter" text field is still available for complex OData expressions.

## Migration Steps

1. **Install the new package:** `npm install n8n-nodes-acumatica-forms`

2. **Open each affected workflow** in the n8n editor.

3. **Reconfigure Acumatica nodes:**
   - Select the correct **Resource** (e.g., `SalesOrder`)
   - Select the correct **Operation** (e.g., `upsert`)
   - Fill in the form fields that appear (e.g., `Customer ID`, `Order Nbr`)

4. **Remove upstream Code/Set nodes** that previously built JSON payloads.

5. **Replace filter inputs:** If you used `_filter` / `_top` / `_select` fields on input items, use the generated filter fields or the "Custom Filter" field in the node UI.

6. **Test and save** each workflow.

## Common Migration Patterns

### Pattern 1: Upsert with Code node

**Before:**
```javascript
// Code node
return [{
  json: {
    CustomerID: { value: "CUST001" },
    OrderNbr: { value: "SO001234" }
  }
}];
```
Then connect to Acumatica node (SalesOrder → upsert).

**After:**
In the Acumatica node:
- Resource: `SalesOrder`
- Operation: `upsert`
- Customer ID: `CUST001`
- Order Nbr: `SO001234`

### Pattern 2: getList with OData filter

**Before:**
Input item with `_filter: "CustomerID/value eq 'CUST001'"`.

**After:**
In the Acumatica node (getList operation):
- Use the `Customer ID Filter` fixedCollection → set operator to `equals`, value to `CUST001`
- Or use `Custom Filter`: `CustomerID/value eq 'CUST001'`

### Pattern 3: Nested objects (e.g., BillToAddress)

**Before:**
```javascript
{
  BillToAddress: {
    AddressLine1: { value: "123 Main St" },
    City: { value: "Springfield" }
  }
}
```

**After:**
In the Acumatica node, expand the `Bill To Address` fixedCollection and fill in `Address Line 1` and `City`.

### Pattern 4: Array fields (e.g., SalesOrder Details)

**Before:**
```javascript
{
  Details: [
    { InventoryID: { value: "ITEM001" }, Quantity: { value: 5 } }
  ]
}
```

**After:**
In the Acumatica node, use the `Details` fixedCollection with `multipleValues: true` to add line items.

## Using Both Packages

If you cannot migrate all workflows immediately, you can use both packages side-by-side:

```bash
# Keep the original JSON-based package
npm install n8n-nodes-acumatica

# Install the new form-based package
npm install n8n-nodes-acumatica-forms
```

Both packages can coexist in your n8n instance.

## Known Limitations

- Field generation is build-time only; if Acumatica adds new fields in a patch, you must rebuild.
- Very large resources (SalesOrder, Invoice) have many fields — scroll to find what you need.
- Custom Acumatica endpoints outside the swagger.json are not supported.
