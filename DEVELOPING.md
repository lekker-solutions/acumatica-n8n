# Developing & testing locally

How to build this node package after cloning and run it against a real Acumatica instance.
For architecture and the source-tree map, see [CLAUDE.md](./CLAUDE.md).

## Prerequisites

- **Node.js 18.17+** (20+ recommended; 22 is fine) and npm.
- An Acumatica instance with an OAuth 2.0 **Connected Application** registered
  (System → Integration → Connected Applications) for the live test.

There is no runtime dependency and no test runner — `npm install` pulls dev tooling only
(TypeScript, gulp, `n8n-workflow` types).

## Build

```bash
git clone git@github.com:lekker-solutions/n8n-nodes-acumatica.git
cd n8n-nodes-acumatica
npm install
npm run build
```

`npm run build` does three things in order:

1. `tsc` — compiles `src/` → `dist/`.
2. `scripts/precompile.js` — bakes each Default node's `cache.json` from its bundled
   `swagger.json`.
3. `gulp build:icons` — copies `acu.png`, the `*.node.json` codex files, and the swaggers
   into the `dist` node dirs.

Run `npm run lint` to check against n8n's community-node verification ruleset
(`@n8n/eslint-plugin-community-nodes`, configured in `eslint.config.mjs`).

For iterating, `npm run dev` runs `tsc --watch`. Note it only recompiles TypeScript — it does
**not** run precompile or gulp, so the Default nodes fall back to building the schema cache from
`swagger.json` on the fly (slower first load, same result). Run a full `npm run build` before a
release or whenever you change a swagger, an icon, or a codex file.

## Offline check (no instance needed)

Confirms the swagger → n8n builder still produces the expected shape after a change:

```bash
node -e '
const b = require("./dist/builder/index.js");
const doc = require("./src/nodes/ACM_Default_25_200_001/swagger.json");
const cache = b.buildCache(doc);
console.log(cache.resources.length);            // 119
console.log(cache.fields.SalesOrder.length);    // 72
'
```

## Run in a local n8n

The node loads into a locally running n8n via an npm symlink.

```bash
# 1. In this package (after npm run build)
npm link

# 2. Install n8n globally if you don't have it
npm install -g n8n

# 3. Register the package in n8n's custom-nodes folder
#    POSIX:   ~/.n8n/custom        Windows: %USERPROFILE%\.n8n\custom
mkdir -p ~/.n8n/custom
cd ~/.n8n/custom
npm init -y          # only the first time
npm link n8n-nodes-acumatica

# 4. Start n8n (opens http://localhost:5678)
n8n start
```

n8n scans the custom folder at startup, so **restart n8n after every rebuild** to pick up
changes. (Alternatively, point `N8N_CUSTOM_EXTENSIONS` at the package's `dist` dir instead of
steps 1 and 3.)

## Live test checklist

In the n8n editor:

1. **Credential** — add an *Acumatica OAuth2 API* credential: instance URL (with tenant path),
   Client ID (`GUID@TenantName`), Client Secret. Click **Connect**, complete the OAuth flow, and
   confirm the connection test passes (it calls `GET /entity`).
2. **Dropdowns** — drop in an *Acumatica API - Endpoint Default 25 200 001* node. Confirm
   **Resource** populates, then **Operation**, **Action** (for Invoke Action), and the **Fields**
   resource mapper all load.
3. **Round-trip** — exercise the operations end to end:
   - *Get List* with **Return All** on (verify it pages past one batch on a large entity).
   - *Get* by keys, including a key value with a space (verifies path encoding).
   - *Create/Update* a record, then *Get* it back.
   - *Invoke Action* — ideally a long-running one, to exercise the HTTP 202 polling.
4. **Custom endpoint** — repeat the dropdown check with the *Custom Endpoint* node, supplying an
   Endpoint Name + Version, to confirm the live swagger fetch works.

The connection test is version-agnostic, so the credential validates against both a 2024 R2 and
a 2025 R2 instance.
