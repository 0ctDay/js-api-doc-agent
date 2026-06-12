---
name: js-api-doc-agent
description: Recover API documentation from authorized SPA/front-end applications by crawling pages with Playwright, optionally using StorageState/Cookie/Header authentication, recursively collecting related external JavaScript, filtering business JavaScript from libraries, chunking code, and generating evidence-backed Markdown, JSON inventory, and OpenAPI 3.0 documentation. Use when Codex needs to analyze a JavaScript SPA and produce API docs, route-to-API mappings, auth notes, confidence reports, OpenAPI specs, or API inventories.
---

# JS API Doc Agent

Use this skill only for authorized targets. Do not actively call business APIs, submit forms, delete data, publish data, change account state, or click dangerous controls unless the user explicitly authorizes that action.

## Workflow

### 1. Prepare

Confirm:

- Target URL.
- Whether authentication is required.
- Whether related external JavaScript should be recursively collected.

Install dependencies:

```bash
npm install
npm run install:browsers
```

### 2. Crawl

No authentication:

```bash
npm run crawl -- --url https://example.com --output workspace/raw
```

StorageState authentication:

```bash
npx playwright codegen --save-storage=storageState.json https://example.com
npm run crawl -- --url https://example.com --auth storageState.json
```

Cookie authentication:

```bash
npm run crawl -- --url https://example.com --cookie "session=abc123; token=xyz"
```

Header authentication:

```bash
npm run crawl -- --url https://example.com --header "Authorization: Bearer token123"
```

Config-based crawl:

```bash
npm run crawl -- --config config/example.config.json
```

### 3. Collect Related External JS

Run this when the target loads important JavaScript from related domains such as `api.*`, `cdn.*`, `static.*`, subdomains, or configured allow-list domains:

```bash
npm run crawl:external -- --input workspace/raw --depth 3
```

The tool saves related files into `workspace/raw/js/` and writes `workspace/raw/external-js-report.json`.

### 4. Classify And Chunk JS

```bash
npm run classify -- --input workspace/raw/js --output workspace/filtered
npm run chunk -- --input workspace/filtered/business-js --output workspace/output/chunks.jsonl
```

Keep `workspace/filtered/uncertain-js/` available for API analysis. Do not discard uncertain files unless evidence proves they are libraries.

### 5. Analyze APIs

Analyze runtime `workspace/raw/network/network.jsonl` together with:

- `workspace/filtered/business-js/`
- `workspace/filtered/uncertain-js/`
- `workspace/raw/routes.json`
- `workspace/raw/sourcemaps/`
- `workspace/raw/external-js-report.json`

Runtime requests are the strongest evidence. Static code and SourceMaps are supporting evidence.

### 6. Generate Output

Required output files:

- `workspace/output/openapi.yaml`: OpenAPI 3.0.3 spec for Swagger UI, Postman, and API tooling.
- `workspace/output/openapi.json`: JSON version of the OpenAPI spec.
- `workspace/output/API-Doc.md`: human-readable API documentation.
- `workspace/output/api-inventory.json`: structured API inventory used by tools.
- `workspace/output/api-calls-by-page.md`: route/page to API mapping.
- `workspace/output/confidence-report.md`: confidence and uncertainty report.

Generate OpenAPI from an inventory:

```bash
npm run generate:openapi -- --input workspace/output/api-inventory.json --output workspace/output/openapi.yaml
npm run validate:openapi -- --input workspace/output/openapi.yaml
```

## OpenAPI Requirements

Use OpenAPI `3.0.3`. Every operation should include:

- `summary`: one short description.
- `description`: function, usage scenario, business logic, notes, error codes, and evidence.
- `operationId`: unique stable identifier.
- `parameters` and/or `requestBody`: complete request schema when evidence exists.
- `responses`: response schema and examples when observed.
- `security`: auth requirements or `[]` for public endpoints.

## References

- `skills/main-orchestrator.md`: end-to-end orchestration and output requirements.
- `skills/spa-crawler.md`: Playwright collection, authentication, and safe interaction rules.
- `skills/js-library-filter.md`: business/library/uncertain JS classification guidance.
- `skills/api-reverse-analyzer.md`: API extraction, auth detection, evidence, and output schema.
- `skills/openapi-generator.md`: OpenAPI 3.0 generation requirements.

Read the relevant reference before doing that phase.

## Evidence Rules

- Preserve file names, offsets, route names, parent external JS URL, and runtime request records for every API conclusion.
- Mark uncertain endpoints as `suspected`, not confirmed.
- Prefer runtime request evidence over SourceMap source, and SourceMap source over minified bundle guesses.
- Include confidence in generated documentation and inventory.
