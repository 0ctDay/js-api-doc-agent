# OpenAPI 生成 SKILL

## 目标

从 `workspace/output/api-inventory.json` 生成标准 OpenAPI 3.0.3 文档，便于导入 Swagger UI、Postman、Apifox 等工具。

## 输入

- `workspace/output/api-inventory.json`
- `workspace/output/API-Doc.md`，可选，用于补充说明
- `workspace/output/confidence-report.md`，可选，用于补充置信度说明

## 输出

必须输出：

- `workspace/output/openapi.yaml`
- `workspace/output/openapi.json`

建议输出：

- `workspace/output/api-examples/`
- `workspace/output/API-Parameters-Detail.md`

## 命令

```bash
npm run generate:openapi -- --input workspace/output/api-inventory.json --output workspace/output/openapi.yaml
npm run validate:openapi -- --input workspace/output/openapi.yaml
```

## OpenAPI 要求

- 版本固定为 `3.0.3`。
- 必须包含 `info`、`paths`、`components`。
- `servers` 应来自目标 URL 或运行时请求推断。
- `components.securitySchemes` 至少覆盖 Bearer Token 和 Cookie Session。
- 每个接口必须保留证据和置信度，可写入 `description` 或扩展字段。

## Operation 要求

每个接口必须包含：

- `tags`：业务模块。
- `summary`：一句话说明。
- `description`：功能说明、使用场景、业务逻辑、注意事项、错误码说明、证据。
- `operationId`：唯一且稳定。
- `parameters`：query、path、header 参数。
- `requestBody`：body 参数。
- `responses`：响应 schema 和示例。
- `security`：认证要求；公开接口使用 `security: []`。

## Schema 推断原则

1. 运行时请求体和响应体优先。
2. TypeScript、JSDoc、表单字段次之。
3. 变量名推断最后使用，并降低置信度。
4. 无法确认类型时使用 `string` 或 `object`，并在说明中标记不确定。

## 描述规范

接口 `description` 应包含：

```md
功能说明。

## 使用场景
- 场景 1

## 业务逻辑
1. 步骤 1

## 注意事项
- 限流、权限、状态依赖等。

## 错误码
- 400: 参数错误

## 证据
- runtime: GET /api/example
- source: workspace/filtered/business-js/example.js
- confidence: 0.9
```
