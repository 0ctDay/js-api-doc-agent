# JS API 文档还原主调度 SKILL

## 目标

针对一个已授权测试的 SPA 应用，尽可能从前端页面、HTML、JavaScript、SourceMap、运行时网络请求中还原 API 文档。

最终输出：

1. `workspace/output/openapi.yaml`
2. `workspace/output/openapi.json`
3. `workspace/output/API-Doc.md`
4. `workspace/output/api-inventory.json`
5. 页面与接口调用关系
6. 参数与鉴权信息
7. 可信度报告
8. 无法确认的疑似接口列表

## 输入

- `target_url`：目标站点入口 URL
- `auth`：可选认证配置，支持 `storageState`、Cookie、Header
- `crawl.crawl_depth`：页面遍历深度，默认 3
- `crawl.max_pages`：最多采集页面数，默认 100
- `crawl.same_origin_only`：是否只采集同源资源，默认 true
- `external_js`：可选外链 JS 递归采集配置
- `output_dir`：输出目录

## 总流程

### 阶段 1：SPA 采集

调用 `spa-crawler` 子 SKILL。

目标：

- 打开入口页面
- 自动识别 SPA 路由
- 尽可能记录菜单、按钮、侧边栏、Tab、分页入口
- 保存访问过的页面 HTML
- 保存所有 JS 文件
- 保存 SourceMap 文件
- 保存运行时网络请求
- 保存路由与页面关系
- 可选：递归采集相关外链 JS

输出：

- `workspace/raw/pages/`
- `workspace/raw/js/`
- `workspace/raw/sourcemaps/`
- `workspace/raw/network/`
- `workspace/raw/crawl-report.json`
- `workspace/raw/external-js-report.json`

### 阶段 2：库文件排除

调用 `js-library-filter` 子 SKILL。

目标：

- 排除第三方库
- 排除框架 runtime
- 排除 polyfill
- 排除 webpack / vite / chunk loader
- 保留业务相关 JS
- 对无法判断的 JS 标记为 uncertain，不直接删除

输出：

- `workspace/filtered/business-js/`
- `workspace/filtered/library-js/`
- `workspace/filtered/uncertain-js/`
- `workspace/filtered/filter-report.md`

### 阶段 3：API 还原分析

调用 `api-reverse-analyzer` 子 SKILL。

目标：

- 从业务 JS 中提取 API endpoint
- 识别 HTTP method
- 识别请求参数
- 识别 header / token / auth 机制
- 识别接口所属模块
- 识别接口调用页面
- 识别请求封装函数
- 识别 baseURL
- 识别错误码、响应结构、分页结构

中间输出：

- `workspace/output/API-Doc.md`
- `workspace/output/api-inventory.json`
- `workspace/output/api-calls-by-page.md`
- `workspace/output/confidence-report.md`

### 阶段 4：OpenAPI 生成

调用 `openapi-generator` 子 SKILL。

目标：

- 生成 OpenAPI 3.0.3 规范
- 同时输出 YAML 和 JSON
- 保留接口证据、认证要求和置信度信息
- 让结果可导入 Swagger UI、Postman 等工具

输出：

- `workspace/output/openapi.yaml`
- `workspace/output/openapi.json`

## 调度原则

1. 不在代码中固化业务判断。
2. “是否为业务 JS”“接口含义”“参数含义”“模块归属”等判断优先交给 LLM。
3. 代码只负责采集、切分、索引、去重、格式化。
4. 对不确定的结论必须标记 `confidence`。
5. 不允许把疑似接口直接当成确认接口。
6. 所有接口必须保留证据来源，包括 JS 文件名、代码片段位置、运行时请求记录。
7. 如果静态分析和运行时网络请求冲突，以运行时请求为高可信证据。
8. OpenAPI 是标准化输出，Markdown 是人工阅读输出，JSON inventory 是机器处理中间结果。

## MVP 范围

第一版只完成：

1. 输入一个 SPA URL。
2. 自动访问首页。
3. 保存 HTML / JS / XHR。
4. 过滤第三方库。
5. 分析业务 JS。
6. 输出 API 文档和 OpenAPI 规范。

暂不做：

- 复杂登录自动化
- 危险按钮点击
- 完整业务流程遍历
- 接口主动调用
- 漏洞扫描
- 接口爆破
