# JS API Doc Agent 改善建议

**生成时间**: 2026-06-12
**基于版本**: v0.1.0

---

## 目录

1. [认证采集改为可选配置](#一认证采集改为可选配置)
2. [外链 JS 递归采集](#二外链-js-递归采集)
3. [OpenAPI 格式输出](#三openapi-格式输出)
4. [完整的 SKILL.md 改善版本](#四完整的-skillmd-改善版本)
5. [实施计划](#五实施计划)

---

## 一、认证采集改为可选配置

### 1.1 当前问题

```javascript
// 当前逻辑 - 只支持无认证采集
const contextOptions = { viewport: { width: 1440, height: 1000 } };
if (config.auth_state) contextOptions.storageState = config.auth_state;
```

### 1.2 改善方案

#### 配置文件格式优化

```json
{
  "target_url": "http://v.jingjianx.vip",
  "output_dir": "workspace/raw",

  "auth": {
    "enabled": false,
    "type": "storageState",
    "storageState": "",
    "cookies": [],
    "headers": {}
  },

  "crawl": {
    "max_pages": 100,
    "crawl_depth": 3,
    "headless": true,
    "timeout": 60000
  },

  "external_js": {
    "enabled": true,
    "max_depth": 3,
    "allowed_domains": [],
    "blocked_domains": []
  }
}
```

#### 命令行参数优化

```bash
# 无认证采集（默认）
npm run crawl -- --url http://example.com

# 带 storageState 采集
npm run crawl -- --url http://example.com --auth storageState.json

# 带 Cookie 采集
npm run crawl -- --url http://example.com --cookie "session=abc123; token=xyz"

# 带自定义 Header 采集
npm run crawl -- --url http://example.com --header "Authorization: Bearer xxx"
```

#### SKILL.md 说明更新

```markdown
## 认证配置（可选）

认证为可选项，根据目标网站的访问控制决定是否需要。

### 无认证模式
直接访问公开页面，适用于：
- 公开网站
- 无需登录的系统
- 已知无访问控制的目标

### 认证模式
提供认证信息以访问受保护内容：

#### 方式 1: StorageState 文件
```bash
# 先录制认证流程
npx playwright codegen --save-storage=storageState.json http://target.com

# 使用录制的认证状态采集
npm run crawl -- --url http://target.com --auth storageState.json
```

#### 方式 2: Cookie
```bash
npm run crawl -- --url http://target.com --cookie "session=abc123"
```

#### 方式 3: Header
```bash
npm run crawl -- --url http://target.com --header "Authorization: Bearer token123"
```
```

---

## 二、外链 JS 递归采集

### 2.1 当前问题

```
目标网站: http://v.jingjianx.vip
├── 采集到的 JS: /assets/index.js ✅
├── 外链 JS: https://cdn.example.com/lib.js ❌ (未采集)
└── 外链 JS: https://api.example.com/sdk.js ❌ (未采集)
```

### 2.2 外链关系判断逻辑

```javascript
// external-js-analyzer.js

/**
 * 判断外链 JS 是否与目标网站相关
 *
 * 判断规则（按优先级）：
 * 1. 同主域名（*.example.com 与 example.com）
 * 2. 配置文件中出现的域名
 * 3. JS 代码中引用的 API 域名
 * 4. 已知的 CDN/资源域名模式
 */

function isRelatedDomain(targetDomain, externalDomain) {
  // 1. 完全匹配
  if (targetDomain === externalDomain) return true;

  // 2. 子域名匹配
  const targetRoot = extractRootDomain(targetDomain);
  const externalRoot = extractRootDomain(externalDomain);
  if (targetRoot === externalRoot) return true;

  // 3. 配置域名匹配
  if (config.allowed_domains.includes(externalDomain)) return true;

  // 4. 已知关联域名模式
  const relatedPatterns = [
    /^api\./,           // API 子域名
    /^cdn\./,           // CDN 子域名
    /^static\./,        // 静态资源子域名
    /^assets\./,        // 资源子域名
    /\.example\.com$/,  // 自定义模式
  ];

  return relatedPatterns.some(pattern => pattern.test(externalDomain));
}
```

### 2.3 递归采集流程

```
┌─────────────────────────────────────────────────────────────┐
│                     递归采集流程                              │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. 采集目标页面                                             │
│     ↓                                                        │
│  2. 提取所有 JS 引用                                         │
│     ├── 内链 JS → 直接保存                                   │
│     └── 外链 JS → 进入判断                                   │
│                                                             │
│  3. 外链判断                                                 │
│     ├── 同主域 → 采集并保存                                  │
│     ├── 子域 → 采集并保存                                    │
│     ├── 已配置域名 → 采集并保存                              │
│     └── 其他 → 跳过                                          │
│                                                             │
│  4. 采集外链 JS                                              │
│     ↓                                                        │
│  5. 分析外链 JS 中的新引用                                   │
│     ├── 发现新外链 → 回到步骤 3（递归）                      │
│     └── 无新外链 → 结束                                      │
│                                                             │
│  6. 深度控制                                                 │
│     └── 达到 max_depth → 停止递归                            │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 2.4 配置参数

```json
{
  "external_js": {
    "enabled": true,
    "max_depth": 3,
    "max_files": 50,
    "allowed_domains": [
      "api.jingjianx.vip",
      "cdn.jingjianx.vip"
    ],
    "blocked_domains": [
      "google.com",
      "facebook.com"
    ],
    "file_extensions": [".js", ".mjs", ".cjs"],
    "timeout": 30000,
    "retry": 2
  }
}
```

### 2.5 数据结构

```javascript
// 采集结果结构
{
  "source": "external",
  "url": "https://api.jingjianx.vip/sdk.js",
  "domain": "api.jingjianx.vip",
  "related_reason": "子域名匹配",
  "depth": 1,
  "parent_url": "http://v.jingjianx.vip",
  "file": "abc123.js",
  "size": 12345,
  "references": [
    "https://api.jingjianx.vip/v2/client.js"
  ]
}
```

### 2.6 新增工具

```bash
# 外链 JS 采集（独立工具）
npm run crawl:external -- --input workspace/raw --output workspace/external

# 或集成到主采集流程
npm run crawl -- --url http://example.com --external true --external-depth 3
```

---

## 三、OpenAPI 格式输出

### 3.1 当前问题

- 每次输出格式不统一
- 缺少标准化的接口描述
- 难以直接导入到 API 工具

### 3.2 OpenAPI 3.0 格式模板

```yaml
openapi: 3.0.3
info:
  title: 鲸舰·宝点赚钱系统 API
  description: |
    通过 JS API Doc Agent 自动分析生成的 API 文档

    ## 系统概述
    这是一个门店收银和会员管理系统

    ## 认证方式
    - Bearer Token
    - Cookie Session

    ## 分析信息
    - 目标: http://v.jingjianx.vip
    - 分析时间: 2026-06-12
    - 置信度: 基于静态代码分析
  version: 1.0.0
  contact:
    name: API Support

servers:
  - url: http://v.jingjianx.vip
    description: 生产环境

tags:
  - name: auth
    description: 认证相关接口
  - name: order
    description: 订单管理接口
  - name: payment
    description: 支付处理接口
  - name: member
    description: 会员管理接口
  - name: device
    description: 设备管理接口

paths:
  /basic/auth/sendcode:
    post:
      tags: [auth]
      summary: 发送短信验证码
      description: |
        向指定手机号发送短信验证码

        ## 使用场景
        - 用户注册
        - 登录验证
        - 敏感操作验证

        ## 注意事项
        - 验证码有效期通常为 60 秒
        - 同一手机号 60 秒内只能发送一次
      operationId: sendSmsCode
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [phone]
              properties:
                phone:
                  type: string
                  description: 手机号
                  example: "13800138000"
                  pattern: "^1[3-9]\\d{9}$"
      responses:
        '200':
          description: 发送成功
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/BaseResponse'
              example:
                success: true
                code: 0
                msg: "验证码已发送"
        '400':
          description: 参数错误
        '429':
          description: 发送过于频繁
      security: []

  /basic/auth/code:
    post:
      tags: [auth]
      summary: 短信验证码登录
      description: |
        使用手机号和验证码进行登录

        ## 认证流程
        1. 调用 /basic/auth/sendcode 发送验证码
        2. 用户输入验证码
        3. 调用本接口完成登录
        4. 返回 Token 用于后续请求
      operationId: loginBySmsCode
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [phone, code, remark]
              properties:
                phone:
                  type: string
                  description: 手机号
                code:
                  type: string
                  description: 验证码
                deviceId:
                  type: string
                  description: 设备ID
                rightKey:
                  type: string
                  description: 权限标识
                metaType:
                  type: integer
                  default: 1
                authScene:
                  type: integer
                  default: 2
                remark:
                  type: string
                  description: 授权描述/备注
      responses:
        '200':
          description: 登录成功
          content:
            application/json:
              schema:
                allOf:
                  - $ref: '#/components/schemas/BaseResponse'
                  - type: object
                    properties:
                      data:
                        type: object
                        properties:
                          token:
                            type: string
                          userId:
                            type: string
                          userName:
                            type: string

  /order/cashier/shopcart/calculate:
    post:
      tags: [order]
      summary: 购物车计算
      description: |
        计算购物车商品的总价和折扣

        ## 使用场景
        - 收银台商品结算
        - 会员折扣计算
        - 优惠券应用

        ## 业务逻辑
        1. 接收商品列表
        2. 查询商品价格和折扣方案
        3. 计算会员折扣（如有）
        4. 返回计算结果
      operationId: calculateShopCart
      security:
        - bearerAuth: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [items]
              properties:
                memberAcctId:
                  type: string
                  description: 会员账户ID（可选，用于会员折扣）
                items:
                  type: array
                  description: 商品列表
                  items:
                    type: object
                    required: [goodsId, qty]
                    properties:
                      goodsId:
                        type: string
                        description: 商品ID
                      goodsName:
                        type: string
                        description: 商品名称
                      qty:
                        type: integer
                        minimum: 1
                        description: 数量
                      schemeId:
                        type: string
                        description: 折扣方案ID
                      discountMoney:
                        type: number
                        description: 折扣金额
      responses:
        '200':
          description: 计算成功
          content:
            application/json:
              schema:
                allOf:
                  - $ref: '#/components/schemas/BaseResponse'
                  - type: object
                    properties:
                      data:
                        type: object
                        properties:
                          totalMoney:
                            type: number
                          discountMoney:
                            type: number
                          payMoney:
                            type: number

components:
  schemas:
    BaseResponse:
      type: object
      properties:
        success:
          type: boolean
          description: 是否成功
        code:
          type: integer
          description: 状态码（0=成功，-1=失败）
        msg:
          type: string
          description: 提示信息
        data:
          type: object
          description: 响应数据
        desc:
          type: string
          description: 详细描述

  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
    cookieAuth:
      type: apiKey
      in: cookie
      name: session
```

### 3.3 输出文件结构

```
workspace/output/
├── openapi.yaml              # OpenAPI 3.0 规范文件
├── openapi.json              # OpenAPI 3.0 JSON 格式
├── API-Doc.md                # 可读性强的 Markdown 文档
├── API-Parameters-Detail.md  # 详细参数说明
├── api-inventory.json        # 结构化 API 清单
└── api-examples/             # 请求示例
    ├── auth/
    │   ├── send-code.json
    │   └── login.json
    ├── order/
    │   └── calculate.json
    └── payment/
        └── online-pay.json
```

### 3.4 SKILL.md 输出规范

```markdown
## 输出规范

### 必须输出的文件

1. **openapi.yaml** - OpenAPI 3.0 规范文件
   - 可直接导入 Swagger UI、Postman 等工具
   - 包含完整的接口定义、参数、响应

2. **API-Doc.md** - Markdown 格式文档
   - 便于阅读和分享
   - 包含使用示例和业务说明

3. **api-inventory.json** - 结构化清单
   - 便于程序处理
   - 包含统计信息

### OpenAPI 格式要求

- 版本: OpenAPI 3.0.3
- 必须包含: info, paths, components
- 每个接口必须包含:
  - summary: 简短描述
  - description: 详细说明（包含使用场景）
  - operationId: 唯一操作ID
  - requestBody: 请求参数 schema
  - responses: 响应 schema 和示例
  - security: 认证要求

### 接口描述规范

每个接口的 description 应包含：
1. 功能说明
2. 使用场景
3. 业务逻辑
4. 注意事项
5. 错误码说明

示例：
```yaml
description: |
  向指定手机号发送短信验证码

  ## 使用场景
  - 用户注册
  - 登录验证

  ## 注意事项
  - 验证码有效期 60 秒
  - 同一手机号 60 秒内只能发送一次
```
```

### 3.5 新增工具

```bash
# 生成 OpenAPI 文档
npm run generate:openapi -- --input workspace/output/api-inventory.json --output workspace/output/openapi.yaml

# 验证 OpenAPI 文档
npm run validate:openapi -- --input workspace/output/openapi.yaml

# 预览 API 文档（启动 Swagger UI）
npm run preview:api -- --input workspace/output/openapi.yaml
```

---

## 四、完整的 SKILL.md 改善版本

```markdown
---
name: js-api-doc-agent
description: 从授权的 SPA/前端应用还原 API 文档...
---

# JS API Doc Agent

## 使用须知

仅用于已授权的目标。不主动调用业务接口、不提交表单、不点击危险按钮。

---

## 工作流程

### 第一阶段：环境准备

1. **确认目标**
   - 目标 URL
   - 是否需要认证（可选）

2. **配置认证（如需要）**
   - StorageState 文件
   - 或 Cookie
   - 或 Header

### 第二阶段：数据采集

3. **运行爬虫**
   ```bash
   # 无认证
   npm run crawl -- --url http://target.com

   # 有认证
   npm run crawl -- --url http://target.com --auth storageState.json
   ```

4. **递归采集外链 JS**（可选）
   ```bash
   npm run crawl:external -- --input workspace/raw --depth 3
   ```

### 第三阶段：代码分析

5. **JS 分类**
   ```bash
   npm run classify -- --input workspace/raw/js --output workspace/filtered
   ```

6. **LLM 二次判断**（如需要）
   - 检查 uncertain-js 目录
   - 分析混淆代码

7. **代码切片**
   ```bash
   npm run chunk -- --input workspace/filtered/business-js --output workspace/output/chunks.jsonl
   ```

### 第四阶段：API 分析

8. **提取 API 端点**
   - 从网络日志提取运行时 API
   - 从 JS 代码提取静态 API 定义

9. **分析参数**
   - 提取参数名称和类型
   - 追踪参数来源
   - 推断必填/可选

10. **生成文档**
    - OpenAPI 3.0 格式
    - Markdown 格式
    - JSON 清单

---

## 输出规范

### 必须输出

| 文件 | 格式 | 用途 |
|------|------|------|
| openapi.yaml | OpenAPI 3.0 | 导入 API 工具 |
| API-Doc.md | Markdown | 人工阅读 |
| api-inventory.json | JSON | 程序处理 |

### OpenAPI 格式要求

- 版本: 3.0.3
- 每个接口必须包含:
  - summary: 一句话描述
  - description: 详细说明（含使用场景）
  - operationId: 唯一标识
  - requestBody/response: 完整 schema
  - security: 认证要求

---

## 认证配置（可选）

### 无认证模式
适用于公开网站，无需额外配置。

### 认证模式
```bash
# 方式 1: StorageState
npm run crawl -- --url http://target.com --auth storageState.json

# 方式 2: Cookie
npm run crawl -- --url http://target.com --cookie "session=abc"

# 方式 3: Header
npm run crawl -- --url http://target.com --header "Authorization: Bearer xxx"
```

---

## 外链 JS 采集（可选）

递归采集与目标网站相关的外链 JS：

```bash
npm run crawl:external -- --input workspace/raw --depth 3
```

### 判断规则
1. 同主域名
2. 子域名
3. 配置的允许域名
4. 代码中引用的 API 域名

---

## 参考文档

- `skills/main-orchestrator.md`: 端到端流程
- `skills/spa-crawler.md`: 爬虫配置
- `skills/js-library-filter.md`: JS 分类
- `skills/api-reverse-analyzer.md`: API 分析
- `skills/openapi-generator.md`: OpenAPI 生成（新增）

---

## 证据规则

- 保留文件名、偏移量、路由名
- 不确定的端点标记为 suspected
- 优先级: 运行时请求 > SourceMap > 代码推断
- 包含置信度评级
```

---

## 五、实施计划

### 阶段一：认证可选改造（1-2 小时）

**目标**: 支持多种认证方式，认证为可选项

**任务清单**:
- [ ] 修改 `playwright-crawler.js` 支持新的配置格式
- [ ] 添加 `--cookie` 和 `--header` 命令行参数
- [ ] 更新配置文件验证逻辑
- [ ] 更新 SKILL.md 认证说明

**预期产出**:
- 支持无认证、StorageState、Cookie、Header 四种模式
- 命令行参数更加灵活

---

### 阶段二：OpenAPI 输出（2-3 小时）

**目标**: 统一输出格式，生成标准 OpenAPI 文档

**任务清单**:
- [ ] 创建 `tools/openapi-generator.js`
- [ ] 定义 OpenAPI 模板
- [ ] 实现参数到 Schema 的转换
- [ ] 添加 `npm run generate:openapi` 命令
- [ ] 更新输出目录结构

**预期产出**:
- 生成 `openapi.yaml` 和 `openapi.json`
- 可直接导入 Swagger UI / Postman

---

### 阶段三：外链 JS 递归采集（3-4 小时）

**目标**: 完整采集与目标网站相关的所有 JS 资源

**任务清单**:
- [ ] 创建 `tools/external-js-analyzer.js`
- [ ] 实现域名关系判断逻辑
- [ ] 实现递归采集流程
- [ ] 添加深度控制和去重
- [ ] 配置允许/禁止域名列表
- [ ] 添加 `npm run crawl:external` 命令

**预期产出**:
- 自动识别并采集相关外链 JS
- 防止无限递归和资源浪费

---

### 优先级排序

| 阶段 | 优先级 | 工作量 | 依赖 |
|------|--------|--------|------|
| 认证可选 | ⭐⭐⭐⭐⭐ | 1-2h | 无 |
| OpenAPI 输出 | ⭐⭐⭐⭐⭐ | 2-3h | 无 |
| 外链 JS 递归 | ⭐⭐⭐⭐ | 3-4h | 无 |

**建议实施顺序**: 认证可选 → OpenAPI 输出 → 外链 JS 递归

---

## 六、配置文件完整示例

```json
{
  "target_url": "http://v.jingjianx.vip",
  "output_dir": "workspace/raw",

  "auth": {
    "enabled": false,
    "type": "storageState",
    "storageState": "",
    "cookies": [],
    "headers": {}
  },

  "crawl": {
    "max_pages": 100,
    "crawl_depth": 3,
    "same_origin_only": true,
    "headless": true,
    "timeout": 60000,
    "save_screenshot": true,
    "dangerous_keywords": [
      "删除", "提交", "保存", "确认", "支付", "注销", "重置",
      "delete", "submit", "save", "confirm", "logout", "reset"
    ]
  },

  "external_js": {
    "enabled": true,
    "max_depth": 3,
    "max_files": 50,
    "allowed_domains": [
      "api.jingjianx.vip",
      "cdn.jingjianx.vip"
    ],
    "blocked_domains": [
      "google.com",
      "facebook.com",
      "twitter.com"
    ],
    "file_extensions": [".js", ".mjs", ".cjs"],
    "timeout": 30000,
    "retry": 2
  },

  "output": {
    "openapi_version": "3.0.3",
    "generate_markdown": true,
    "generate_json": true,
    "generate_openapi": true,
    "include_examples": true
  }
}
```

---

## 七、新增文件清单

```
js-api-doc-agent/
├── tools/
│   ├── playwright-crawler.js      # [修改] 支持认证可选
│   ├── js-classifier.js           # [保留]
│   ├── chunker.js                 # [保留]
│   ├── external-js-analyzer.js    # [新增] 外链 JS 分析
│   └── openapi-generator.js       # [新增] OpenAPI 生成
│
├── skills/
│   ├── main-orchestrator.md       # [修改] 更新流程
│   ├── spa-crawler.md             # [修改] 添加认证说明
│   ├── js-library-filter.md       # [保留]
│   ├── api-reverse-analyzer.md    # [修改] 添加参数提取指导
│   └── openapi-generator.md       # [新增] OpenAPI 生成指导
│
├── config/
│   ├── example.config.json        # [修改] 新格式
│   └── openapi-template.yaml      # [新增] OpenAPI 模板
│
└── package.json                   # [修改] 添加新命令
```

---

## 八、package.json 新增命令

```json
{
  "scripts": {
    "crawl": "node tools/playwright-crawler.js",
    "crawl:external": "node tools/external-js-analyzer.js",
    "classify": "node tools/js-classifier.js",
    "chunk": "node tools/chunker.js",
    "generate:openapi": "node tools/openapi-generator.js",
    "validate:openapi": "node tools/openapi-validator.js",
    "preview:api": "npx swagger-ui-serve workspace/output/openapi.yaml",
    "setup": "npm install && npm run install:browsers"
  }
}
```

---

## 九、总结

### 核心改善点

1. **认证可选** - 降低使用门槛，支持更多场景
2. **外链 JS 递归** - 完整采集相关资源，提高分析覆盖率
3. **OpenAPI 输出** - 标准化输出，便于集成和使用

### 预期效果

- **易用性提升**: 无需强制提供认证信息
- **完整性提升**: 采集到所有相关 JS 资源
- **标准化提升**: 输出符合行业标准的 API 文档

### 工作量估算

| 阶段 | 工作量 | 难度 |
|------|--------|------|
| 认证可选 | 1-2 小时 | 低 |
| OpenAPI 输出 | 2-3 小时 | 中 |
| 外链 JS 递归 | 3-4 小时 | 中高 |
| **总计** | **6-9 小时** | - |

---

*文档生成时间: 2026-06-12*
*基于 JS API Doc Agent v0.1.0*
