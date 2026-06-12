# JS 库文件过滤 SKILL

## 目标

从采集到的 JS 文件中区分：

1. 第三方库文件
2. 框架运行时代码
3. 打包器代码
4. 业务 JS
5. 不确定 JS

只将业务 JS 和不确定 JS 交给 API 分析阶段。

## 输入

- `workspace/raw/js/`
- `workspace/raw/sourcemaps/`
- `workspace/raw/resources.json`
- `workspace/raw/network/network.jsonl`

## 判断依据

### 明显第三方库特征

如果 JS 中大量出现以下内容，可以初步判断为库文件：

- React
- Vue
- Angular
- Lodash
- Moment
- Dayjs
- Axios 源码
- Ant Design
- Element UI
- ECharts
- jQuery
- Bootstrap
- Webpack runtime
- Vite runtime
- Babel helpers
- core-js
- regenerator-runtime
- zone.js

### 文件名特征

可能是库文件：

```text
vendor.*
chunk-vendors.*
runtime.*
polyfill.*
react.*
vue.*
element.*
antd.*
echarts.*
lodash.*
moment.*
```

可能是业务文件：

```text
app.*
main.*
index.*
login.*
user.*
system.*
admin.*
permission.*
dashboard.*
router.*
api.*
request.*
service.*
store.*
```

### 业务 JS 特征

优先保留包含以下内容的 JS：

- `/api/`
- `baseURL`
- `axios.create`
- `fetch(`
- `XMLHttpRequest`
- `request({`
- `service({`
- `url:`
- `method:`
- `params:`
- `data:`
- `headers:`
- `Authorization`
- `token`
- `router`
- `routes`
- `permission`
- `menu`
- `role`
- `login`
- `logout`

## 处理流程

### 1. 计算基础特征

对每个 JS 文件计算：

```json
{
  "file": "文件名",
  "size": "大小",
  "hash": "哈希",
  "url": "来源 URL",
  "contains_api_keywords": true,
  "contains_framework_keywords": true,
  "contains_minified_code": true,
  "source_map_available": true
}
```

### 2. 初步规则分类

分成：

- library
- business
- uncertain

### 3. LLM 二次判断

LLM 需要阅读文件摘要、关键片段、变量名、字符串表、SourceMap 信息后判断：

```json
{
  "file": "xxx.js",
  "classification": "business | library | uncertain",
  "reason": "判断理由",
  "confidence": 0.0,
  "evidence": [
    "包含 axios 请求封装",
    "包含业务路由 user/list",
    "包含权限菜单处理"
  ]
}
```

### 4. 保守策略

如果无法判断，归类为 `uncertain`，而不是 `library`。

原则：宁可多保留一点，也不要误删业务 JS。

## 输出

生成：

```text
workspace/filtered/business-js/
workspace/filtered/library-js/
workspace/filtered/uncertain-js/
workspace/filtered/filter-report.md
workspace/filtered/filter-report.json
```

## LLM 决策点

以下判断交给 LLM：

1. 文件是否为业务文件
2. 混合 chunk 中哪些片段是业务代码
3. 某个文件是否值得进入 API 分析
4. 文件属于哪个业务模块
5. 文件中的接口封装模式
