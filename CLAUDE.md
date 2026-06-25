# CLAUDE.md

Guidance for working in this repo.

## What this is

`n8n-nodes-acumatica` — a community node package for the Acumatica ERP contract-based
REST API. It ships three nodes plus an OAuth2 credential.

## Build & verify

```bash
npm install          # n8n-workflow (types) + gulp + typescript + eslint; no runtime deps
npm run build        # tsc -> dist/, precompile per-entity caches, gulp copies assets
npm run lint         # @n8n/eslint-plugin-community-nodes (n8n verification ruleset)
```

Run build/verify from the repo root. `npm run build` runs `tsc`, then
`scripts/precompile.js` (bakes each Default node's `cache.json` from its bundled swagger),
then gulp (copies `acu.png` + the swaggers into the dist node dirs).

`npm run lint` runs n8n's community-node verification ruleset (flat config in
`eslint.config.mjs`). `icon-validation` is disabled for `*.node.ts` because the nodes build
their `description` via the shared `makeDescription()` factory, which that rule cannot inspect.

Offline structural check of the builder (uses a bundled swagger as the spec):

```bash
node -e '
const b = require("./dist/builder/index.js");
const doc = require("./src/nodes/ACM_Default_25_200_001/swagger.json");
const cache = b.buildCache(doc);
console.log(cache.resources.length);            // 119
console.log(cache.fields.SalesOrder.length);    // 72
'
```

A full live test needs OAuth2 credentials against a real instance: link the package into a
local n8n, add a node, and confirm the Resource/Operation/Fields/Action dropdowns populate and
a Get List + Create/Update round-trips.

## Architecture

The nodes are **programmatic** (an `execute()` method) and generate their UI from the Acumatica
swagger — there is no third-party OpenAPI builder and no runtime dependency. The schema source
is split by node: the two `Default` nodes use a **build-time precomputed cache** (instant,
offline); the custom node **fetches the swagger live** at design-time.

```
src/
  credentials/AcumaticaOAuth2Api.credentials.ts   OAuth2 (authorizationCode); base url + tenant
  builder/                                         the whole swagger -> n8n engine
    types.ts        minimal local swagger interfaces (no openapi-types)
    swagger.ts      fetchSwagger(): authenticated GET of .../swagger.json, in-process cache;
                    entityApiBase() builds the REST base URL
    resources.ts    extractResources(): entity names from path keys; startCase()
    operations.ts   the 6 operation options + the method/path/body routing table
    schema.ts       resolveSchema() ($ref + allOf), describeEntity() -> EntityField[];
                    fieldsToColumns()/expandColumns() (scalars -> columns, nested -> JSON columns)
    cache.ts        buildCache(doc): { resources, actions, fields } — the precompute payload
    actions.ts      extractActions(): named POST workflow actions per entity
    body.ts         assembleEntityBody()/assembleActionBody(): re-wrap scalars as {value:x},
                    pass nested JSON through; actions -> {entity, parameters}; buildCustom()
                    emits the custom-field block { custom: { View: { Field: {type,value} } } }
    node.ts         SchemaSource (cache | fetch) + getProvider();
                    makeDescription()/makeMethods()/makeExecute() — shared by all nodes
    index.ts        public exports
  nodes/
    ACM_Default_24_200_001/  Default/24.200.001 — precomputed cache.json (built from swagger.json)
    ACM_Default_25_200_001/  Default/25.200.001 — precomputed cache.json (built from swagger.json)
    ACM_Custom/              user supplies Endpoint Name + Version; dynamic fetch, no bundle
    */*.node.json            codex file per node — editor "Docs" link + categories
scripts/precompile.js                              build step: buildCache() -> dist .../cache.json
```

gulp copies `acu.png`, the `*.node.json` codex files, and the swaggers into the dist node dirs.

### How the UI is built

- **Resource** and **Action** are `loadOptions` dropdowns; **Fields** is a `resourceMapper`. A
  `SchemaSource` (in `node.ts`) decides where the schema comes from:
  - **Default nodes** (`{ cache }`): load the precomputed `cache.json` synchronously — no network,
    no swagger parse. Generated at build time by `scripts/precompile.js` from the committed
    `swagger.json`; falls back to `buildCache(swagger.json)` on the fly if `cache.json` is absent
    (e.g. `npm run dev`, which skips precompile).
  - **Custom node** (`{ fetch: true }`): calls `fetchSwagger()` — authenticated GET of
    `{base}/entity/{name}/{version}/swagger.json`, cached per-URL in-process — and expands the
    selected entity. Surfaces a clear error if it cannot fetch.
- n8n cannot inject `fixedCollection` sub-trees at runtime, so **nested collections**
  (`Details`, addresses) are exposed as **JSON columns** inside the resourceMapper, while
  top-level scalars become individual mapped fields. This is a deliberate trade-off for fast,
  lazy loading.

### Operations (per entity)

Get List, Get (`/{recordId}`), Create/Update (PUT), Delete (`/{recordId}`), Invoke Action
(`POST /{Entity}/{ActionName}`), Attach File (`PUT /{Entity}/{recordId}/files/{filename}`, binary
from an input binary field), Download File (`GET /files/{fileId}`, returns binary; file IDs come
from a record's `files[]` via `$expand=files`). Get and Delete take one **Record ID or Keys** field that serves both
the `/{id}` (GUID) and `/{ids}` (slash-delimited keys) path forms; path segments are
URL-encoded per key (the slash separators are preserved).

**Custom (non-contract) fields** are handled outside the resourceMapper, since they are not in
the swagger/cache: a **Custom Fields** collection (View / Field / Type / Value) on Create/Update
and Invoke Action assembles the `custom` block in the entity body (type drives JSON coercion);
the **`$custom`** query param reads them back. This targets top-level custom fields — for one
nested in a linked/detail entity, include a `custom` block inside that entity's JSON column.

`execute()` runs per input item inside a try/catch that honors `continueOnFail()` and otherwise
throws `NodeApiError`. Get List supports **Return All** (pages `$top`/`$skip` until a short
batch — Acumatica exposes no total count) or a **Limit** (`$top`). Invoke Action treats an HTTP
202 as async and polls the `Location` URL until it stops returning 202. `$filter`/`$select`/
`$expand`/`$custom` query params are available on Get List, Get, and Create/Update.

### Endpoint customization

Acumatica endpoints are user-defined. The `Default/{version}` endpoint exists on every instance
(shipped as the two version nodes); the custom node targets any other endpoint (e.g. `JMS.CRM` /
`1.0`). The credential's URL is the instance base (it may include a session segment such as
`(W(1))`); `endpointName`/`version` are appended by the builder.
