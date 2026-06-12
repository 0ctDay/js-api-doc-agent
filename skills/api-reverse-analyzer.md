# API 还原分析 SKILL

## 目标

从业务 JS、SourceMap、运行时网络请求中还原 API 文档。

## 输入

- `workspace/filtered/business-js/`
- `workspace/filtered/uncertain-js/`
- `workspace/raw/network/network.jsonl`
- `workspace/raw/routes.json`
- `workspace/raw/pages/`
- `workspace/raw/sourcemaps/`
- `workspace/raw/external-js-report.json`

## 分析对象

重点分析：

1. axios 封装
2. fetch 封装
3. XMLHttpRequest
4. GraphQL 请求
5. WebSocket 地址
6. baseURL
7. 请求拦截器
8. 响应拦截器
9. token 处理
10. 错误码处理
11. 路由与接口关系
12. 页面组件与接口关系

## 静态分析规则

### 1. 识别基础请求封装

查找以下模式：

```js
axios.create(...)
axios.get(...)
axios.post(...)
request(...)
service(...)
fetch(...)
XMLHttpRequest(...)
```

识别内容：

- baseURL
- timeout
- headers
- token 位置
- content-type
- 请求拦截器
- 响应拦截器

### 2. 识别 API 定义

查找：

```js
url: "/xxx"
method: "get"
method: "post"
params
data
headers
```

以及：

```js
export function getUserList(params) {
  return request({
    url: "/user/list",
    method: "get",
    params
  })
}
```

输出：

```json
{
  "name": "getUserList",
  "method": "GET",
  "path": "/user/list",
  "params": ["page", "size", "keyword"],
  "body": null,
  "source_file": "user.js",
  "confidence": 0.9
}
```

### 3. 识别动态拼接路径

分析：

```js
"/user/" + id
`/user/${id}`
baseUrl + "/system/menu"
apiPrefix + path
```

输出时标记：

```text
GET /user/{id}
```

并记录：

```json
{
  "dynamic_path": true,
  "path_template": "/user/{id}",
  "raw_expression": "`/user/${id}`"
}
```

### 4. 识别参数

从以下位置提取参数：

- 函数入参
- `params` 字段
- `data` 字段
- query 拼接
- `formData.append`
- `JSON.stringify`
- TypeScript 类型
- JSDoc
- 表单字段
- 页面 HTML input name
- Element UI / Antd form model
- 运行时请求体

### 5. 识别鉴权

分析：

- Authorization header
- Bearer token
- X-Token
- token query
- cookie
- localStorage
- sessionStorage
- CSRF token
- refresh token

输出：

```json
{
  "auth": {
    "type": "Bearer Token",
    "header": "Authorization",
    "token_source": "localStorage.token",
    "confidence": 0.85
  }
}
```

### 6. 结合运行时请求

从 `network.jsonl` 中提取真实请求：

```json
{
  "url": "https://example.com/api/user/list?page=1",
  "method": "GET",
  "status": 200,
  "request_headers": {},
  "request_body": null,
  "response_body_sample": {},
  "page_route": "/user/list"
}
```

运行时请求用于修正静态分析结果。

优先级：

```text
运行时真实请求 > SourceMap 源码 > 业务 JS 静态分析 > 字符串猜测
```

## 输出格式

API 分析阶段必须先生成结构化清单：

- `workspace/output/api-inventory.json`
- `workspace/output/API-Doc.md`
- `workspace/output/api-calls-by-page.md`
- `workspace/output/confidence-report.md`

`api-inventory.json` 作为 OpenAPI 生成的输入，字段应稳定。

### API inventory 结构

```json
{
  "target": "https://example.com",
  "title": "Recovered API",
  "version": "1.0.0",
  "apis": [
    {
      "module": "用户管理",
      "name": "查询用户列表",
      "method": "GET",
      "path": "/api/user/list",
      "description": "查询用户列表，支持分页和关键词搜索。",
      "params": [
        {
          "name": "page",
          "in": "query",
          "type": "number",
          "required": false,
          "description": "页码",
          "confidence": 0.8
        }
      ],
      "auth": {
        "required": true,
        "type": "Bearer Token"
      },
      "source": {
        "files": ["user.js"],
        "routes": ["/system/user"],
        "runtime_observed": true,
        "external_parent_url": ""
      },
      "confidence": 0.9,
      "status": "confirmed"
    }
  ]
}
```

### Markdown API 文档

```md
# API 文档

## 用户管理

### GET /api/user/list

功能：查询用户列表

来源：

- JS 文件：`user.js`
- 页面路由：`/system/user`
- 运行时请求：已观察到
- 可信度：高

请求参数：

| 参数 | 位置 | 类型 | 必填 | 说明 | 可信度 |
|---|---|---|---|---|---|
| page | query | number | 否 | 页码 | 高 |
| size | query | number | 否 | 每页数量 | 高 |
| keyword | query | string | 否 | 搜索关键词 | 中 |

请求头：

| Header | 说明 |
|---|---|
| Authorization | Bearer Token |

响应结构：

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [],
    "total": 0
  }
}
```

证据：

```text
source: workspace/filtered/business-js/user.js
function: getUserList
route: /system/user
runtime: GET /api/user/list?page=1
```
```

### JSON API 文档

```json
{
  "apis": [
    {
      "module": "用户管理",
      "name": "查询用户列表",
      "method": "GET",
      "path": "/api/user/list",
      "params": [
        {
          "name": "page",
          "in": "query",
          "type": "number",
          "required": false,
          "confidence": 0.8
        }
      ],
      "auth": {
        "required": true,
        "type": "Bearer Token"
      },
      "source": {
        "files": ["user.js"],
        "routes": ["/system/user"],
        "runtime_observed": true
      },
      "confidence": 0.9
    }
  ]
}
```

## LLM 决策点

以下判断交给 LLM：

1. 接口功能命名
2. 接口所属模块
3. 参数语义
4. 参数是否必填
5. 响应字段含义
6. 鉴权机制解释
7. 动态路径还原
8. 页面与接口关系
9. 接口可信度评级
