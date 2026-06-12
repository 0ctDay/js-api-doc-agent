# JS API Doc Agent

一个通过 Playwright + LLM Skill 驱动的 SPA API 文档还原项目骨架。

## 目标

针对已授权测试的 SPA 应用，自动或半自动完成：

1. 使用 Playwright 采集页面、HTML、JS、SourceMap、XHR / Fetch 请求。
2. 支持无认证、StorageState、Cookie、Header 四种采集模式。
3. 递归采集与目标站点相关的外链 JS。
4. 排除第三方库、框架 runtime、polyfill、打包器代码。
5. 分析业务 JS 与运行时请求，还原 API 文档。
6. 输出 Markdown、JSON inventory、OpenAPI 3.0 YAML/JSON。

## 项目结构

```text
js-api-doc-agent/
├── SKILL.md
├── skills/
│   ├── main-orchestrator.md
│   ├── spa-crawler.md
│   ├── js-library-filter.md
│   ├── api-reverse-analyzer.md
│   └── openapi-generator.md
├── tools/
│   ├── playwright-crawler.js
│   ├── external-js-analyzer.js
│   ├── js-classifier.js
│   ├── chunker.js
│   ├── openapi-generator.js
│   └── openapi-validator.js
├── config/
│   ├── example.config.json
│   └── openapi-template.yaml
└── workspace/
    ├── raw/
    ├── filtered/
    └── output/
```

## 安装

```bash
npm run setup
```

## 运行采集

无认证：

```bash
npm run crawl -- --url https://example.com --output workspace/raw
```

StorageState：

```bash
npx playwright codegen --save-storage=storageState.json https://example.com
npm run crawl -- --url https://example.com --auth storageState.json
```

Cookie：

```bash
npm run crawl -- --url https://example.com --cookie "session=abc123; token=xyz"
```

Header：

```bash
npm run crawl -- --url https://example.com --header "Authorization: Bearer token123"
```

配置文件：

```bash
npm run crawl -- --config config/example.config.json
```

## 外链 JS 递归采集

```bash
npm run crawl:external -- --input workspace/raw --depth 3
```

输出：

- `workspace/raw/external-js-report.json`
- 新采集的 JS 文件写入 `workspace/raw/js/`

## JS 初步分类

```bash
npm run classify -- --input workspace/raw/js --output workspace/filtered
```

说明：`tools/js-classifier.js` 只是规则层初筛，真正的业务判断应按 `skills/js-library-filter.md` 中定义的 LLM 流程完成。

## JS 切片

```bash
npm run chunk -- --input workspace/filtered/business-js --output workspace/output/chunks.jsonl
```

## OpenAPI 生成

在 LLM 分析生成 `workspace/output/api-inventory.json` 后执行：

```bash
npm run generate:openapi -- --input workspace/output/api-inventory.json --output workspace/output/openapi.yaml
npm run validate:openapi -- --input workspace/output/openapi.yaml
```

## LLM Skill 使用方式

推荐执行顺序：

1. `SKILL.md`
2. `skills/main-orchestrator.md`
3. `skills/spa-crawler.md`
4. `skills/js-library-filter.md`
5. `skills/api-reverse-analyzer.md`
6. `skills/openapi-generator.md`

代码负责采集、切片、索引、保存文件和标准格式转换；业务判断、接口命名、模块归属、参数语义、可信度评级由 LLM 完成。

## 安全边界

本项目仅用于已授权的网站分析、内部资产梳理、前端 API 文档恢复和安全测试前置资产识别。默认不主动调用接口、不提交表单、不点击危险按钮。
