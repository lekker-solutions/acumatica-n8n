# CLAUDE.md

Guidance for working in this repo.

## What this is

`n8n-nodes-acumatica` — a community node package for the Acumatica ERP contract-based
REST API. It ships three nodes plus an OAuth2 credential.

## Build & verify

```bash
npm install          # n8n-workflow (types) + gulp + typescript; no runtime deps
npm run build        # tsc -> dist/, then gulp copies acu.png into each node dir
```

Offline structural check of the builder (uses a bundled swagger as the spec):

```bash
node -e '
const b = require("./dist/builder/index.js");
const doc = require("./src/nodes/ACM_Default_25_200_001/swagger.json");
console.log(b.extractResources(doc).length);           // 119
console.log(b.expandColumns(doc, "SalesOrder").length); // 72
'
```

A full live test needs OAuth2 credentials against a real instance: link the package into a
local n8n, add a node, and confirm the Resource/Operation/Fields/Action dropdowns populate and
a Get List + Create/Update round-trips.

## Architecture

The nodes are **programmatic** (an `execute()` method) and generate their UI **dynamically** at
design-time — there is no third-party OpenAPI builder and no runtime dependency.

```
src/
  credentials/AcumaticaOAuth2Api.credentials.ts   OAuth2 (authorizationCode); base url + tenant
  builder/                                         the whole swagger -> n8n engine
    types.ts        minimal local swagger interfaces (no openapi-types)
    swagger.ts      fetchSwagger(): authenticated GET of .../swagger.json, in-process cache,
                    bundled-doc fallback; entityApiBase() builds the REST base URL
    resources.ts    extractResources(): entity names from path keys; startCase()
    operations.ts   the 8 operation options + the method/path/body routing table
    schema.ts       resolveSchema() ($ref + allOf), describeEntity()/expandColumns()
                    (value-wrappers -> scalar columns; nested object/array -> JSON columns)
    actions.ts      extractActions(): named POST workflow actions per entity
    body.ts         assembleEntityBody()/assembleActionBody(): re-wrap scalars as {value:x},
                    pass nested JSON through; actions -> {entity, parameters}
    node.ts         makeDescription()/makeMethods()/makeExecute() — shared by all nodes
    index.ts        public exports
  nodes/
    ACM_Default_24_200_001/  Default/24.200.001 — dynamic fetch, bundled swagger.json fallback
    ACM_Default_25_200_001/  Default/25.200.001 — dynamic fetch, bundled swagger.json fallback
    ACM_Custom/              user supplies Endpoint Name + Version; dynamic only, no bundle
```

### How the UI is built

- **Resource** and **Action** are `loadOptions` dropdowns; **Fields** is a `resourceMapper`. Each
  calls `fetchSwagger()` and expands only the selected entity, so node startup is cheap and the
  editor payload stays small. The swagger is fetched from the live instance
  (`{base}/entity/{name}/{version}/swagger.json`) using the node's OAuth2 credential and cached
  per-URL in-process.
- The two `Default` nodes pass their committed `swagger.json` as a fallback used when the live
  fetch fails (offline / no creds yet). The custom-endpoint node has no fallback and surfaces a
  clear error if it cannot fetch.
- n8n cannot inject `fixedCollection` sub-trees at runtime, so **nested collections**
  (`Details`, addresses) are exposed as **JSON columns** inside the resourceMapper, while
  top-level scalars become individual mapped fields. This is a deliberate trade-off for fast,
  lazy loading.

### Operations (per entity)

Get List, Get by Keys (`/{ids}`), Get by ID (`/{id}`), Create/Update (PUT), Delete by Keys,
Delete by ID, Invoke Action (`POST /{Entity}/{ActionName}`), Attach File
(`PUT /{Entity}/{ids}/files/{filename}`, binary from an input binary field).

### Endpoint customization

Acumatica endpoints are user-defined. The `Default/{version}` endpoint exists on every instance
(shipped as the two version nodes); the custom node targets any other endpoint (e.g. `JMS.CRM` /
`1.0`). The credential's URL is the instance base (it may include a session segment such as
`(W(1))`); `endpointName`/`version` are appended by the builder.
