# n8n-nodes-acumatica

n8n community nodes for the **Acumatica ERP contract-based REST API**. The nodes generate their
UI directly from the Acumatica swagger, so they cover every entity your endpoint exposes.

## Installation

Install via n8n Community Nodes:

1. Go to **Settings → Community Nodes**
2. Click **Install**
3. Enter `n8n-nodes-acumatica`

## Credentials

Uses OAuth 2.0 (Authorization Code). Register the application in Acumatica under
**System → Integration → Connected Applications**, then provide:

- **Acumatica Instance URL** — the instance base, including the tenant path
  (e.g. `https://yourinstance.acumatica.com/TenantName`)
- **Client ID** — with tenant suffix, e.g. `GUID@TenantName`
- **Client Secret**

## Endpoints

- **Acumatica API - Endpoint Default 24 200 001** — the `Default/24.200.001` endpoint (2024 R2)
- **Acumatica API - Endpoint Default 25 200 001** — the `Default/25.200.001` endpoint (2025 R2)
- **Acumatica API - Custom Endpoint** — any user-defined endpoint; you supply the **Endpoint
  Name** and **Version** (e.g. `JMS.CRM` / `1.0`)

## Development

See [DEVELOPING.md](./DEVELOPING.md) for the full build, local-n8n, and live-test guide, and
[CLAUDE.md](./CLAUDE.md) for architecture details.

```bash
npm install      # dev tooling only; the package has no runtime dependencies
npm run build    # tsc -> dist/, precompile schema caches, copy assets
npm run lint     # n8n community-node verification ruleset
npm run dev      # tsc --watch
```

## License

MIT
