# n8n-nodes-acumatica

n8n community nodes for Acumatica ERP API integration.

**v2.0.0** introduces dynamic form fields generated from the Acumatica OpenAPI schema — no more JSON payloads required.

> **Upgrading from v1.x?** See [MIGRATION.md](MIGRATION.md) for step-by-step instructions.

## Installation

Install via n8n Community Nodes:

1. Go to Settings → Community Nodes
2. Click "Install"
3. Enter `n8n-nodes-acumatica`

## Credentials

Uses OAuth 2.0 Authorization Code flow. You'll need:

- Acumatica instance URL
- Client ID (with tenant suffix, e.g., `GUID@TenantName`)
- Client Secret

Configure in Acumatica: System → Integration → Connected Applications

## Nodes

- **Acumatica Default 24.200.001** - For Acumatica 2024 R2
- **Acumatica Default 25.200.001** - For Acumatica 2025 R2

## Usage

### Basic Operations

1. Add an **Acumatica** node to your workflow
2. Select the **Resource** (e.g., `SalesOrder`, `Customer`, `Invoice`)
3. Select the **Operation** (e.g., `upsert`, `get`, `getList`, `delete`)
4. Fill in the form fields that appear — no JSON required

### Example: Create/Update a Sales Order

- Resource: `SalesOrder`
- Operation: `upsert`
- Customer ID: `CUST001`
- Order Nbr: `SO001234`
- Description: `My order`

Expand the **Details** fixedCollection to add line items with Inventory ID, Quantity, etc.

### Example: Query Sales Orders

- Resource: `SalesOrder`
- Operation: `getList`
- Use the **Customer ID Filter** → operator: `equals`, value: `CUST001`
- Or use **Custom Filter** for advanced OData: `OrderDate/value gt 2024-01-01T00:00:00`

### Example: Get a Single Record

- Resource: `Customer`
- Operation: `get`
- ID: `CUST001`

### Example: Delete a Record

- Resource: `SalesOrder`
- Operation: `delete`
- ID: `SO001234`

## Building from Source

```bash
# Clone the repo
git clone https://github.com/lekker-solutions/n8n-nodes-acumatica.git
cd n8n-nodes-acumatica

# Install dependencies
npm install

# Build (generates field definitions from swagger.json, then compiles TypeScript)
npm run build

# Link to local n8n for testing
npm link
cd ~/.n8n/nodes
npm link n8n-nodes-acumatica

# Restart n8n
n8n start
```

## License

MIT
