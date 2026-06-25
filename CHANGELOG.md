# Changelog

All notable changes to `n8n-nodes-acumatica` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.5] - 2026-06-25

### Added

- **Custom (non-contract) fields** on Create/Update and Invoke Action. A new
  **Custom Fields** collection (View / Field / Type / Value) assembles
  Acumatica's `custom` block in the request body, with the type token driving
  JSON coercion (boolean / integer / decimal / string). Read them back with the
  `$custom` query parameter.
- **Usable as an AI tool.** The nodes now expose a `…Tool` variant, so they can
  be connected to an MCP Server Trigger or an AI Agent and called as tools.

## [0.2.0]

### Changed

- Replaced the tag-driven npm publish workflow with a manual `publish.ps1`
  script (build, lint, publish, tag, push).

## [0.1.4]

### Changed

- Replaced the third-party OpenAPI builder with a built-in swagger → n8n engine
  (no runtime dependency); schema served from a precompiled cache for the
  Default nodes and a live fetch for the Custom node.
- Updated the OAuth2 credential to respect the configured OAuth flow.

[Unreleased]: https://github.com/lekker-solutions/n8n-nodes-acumatica/compare/v0.2.5...HEAD
[0.2.5]: https://github.com/lekker-solutions/n8n-nodes-acumatica/releases/tag/v0.2.5
[0.2.0]: https://github.com/lekker-solutions/n8n-nodes-acumatica/releases/tag/v0.2.0
[0.1.4]: https://github.com/lekker-solutions/n8n-nodes-acumatica/releases/tag/v0.1.4
