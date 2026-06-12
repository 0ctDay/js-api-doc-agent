# SPA 采集 SKILL

## 目标

使用 Playwright 尽可能发现 SPA 应用中的页面、路由、JS 资源、SourceMap 和运行时 API 请求，并保存到本地。

## 输入

- `target_url`
- `auth`：可选，支持 storageState、Cookie、Header
- `crawl.max_pages`：默认 100
- `crawl.crawl_depth`：默认 3
- `crawl.same_origin_only`：默认 true
- `external_js`：可选，相关外链 JS 递归采集配置
- `output_dir`

## 认证配置（可选）

认证不是强制项，根据目标网站访问控制决定是否启用。

### 无认证模式

适用于公开页面或无需登录的系统：

```bash
npm run crawl -- --url https://target.example
```

### StorageState

先录制登录态，再用登录态采集：

```bash
npx playwright codegen --save-storage=storageState.json https://target.example
npm run crawl -- --url https://target.example --auth storageState.json
```

### Cookie

```bash
npm run crawl -- --url https://target.example --cookie "session=abc123; token=xyz"
```

### Header

```bash
npm run crawl -- --url https://target.example --header "Authorization: Bearer token123"
```

## 采集对象

需要保存：

1. HTML
2. JS 文件
3. SourceMap
4. CSS，可选
5. 页面截图，可选
6. XHR / Fetch 请求
7. GraphQL 请求
8. WebSocket 连接信息，可选
9. 页面路由
10. localStorage / sessionStorage 关键字段
11. 相关外链 JS，可选

## Playwright 操作策略

### 初始化浏览器

- 使用 Chromium
- 支持 headless / headed
- 支持加载登录态 `storageState`
- 支持设置 Cookie
- 支持设置额外 Header
- 设置合理 viewport
- 设置超时时间
- 开启 request / response 监听

### 资源拦截

监听：

- document
- script
- xhr
- fetch
- websocket
- sourcemap
- stylesheet

保存规则：

- HTML 保存到 `raw/pages/`
- JS 保存到 `raw/js/`
- SourceMap 保存到 `raw/sourcemaps/`
- XHR / Fetch 保存到 `raw/network/network.jsonl`

### 外链 JS 递归采集

当主站引用外链 JS 时，按以下规则判断是否采集：

1. 与目标域名完全匹配。
2. 与目标域名同主域，例如 `cdn.example.com` 和 `example.com`。
3. 命中 `external_js.allowed_domains`。
4. 命中常见关联域名模式，例如 `api.*`、`cdn.*`、`static.*`、`assets.*`。

必须遵守：

- 命中 `external_js.blocked_domains` 时跳过。
- 达到 `external_js.max_depth` 时停止递归。
- 达到 `external_js.max_files` 时停止采集。
- 输出 `external-js-report.json`，记录 `url`、`domain`、`related_reason`、`depth`、`parent_url`、`file`、`references`。

### SPA 路由发现

从以下位置发现路由：

- 页面中的 `<a href>`
- Vue Router / React Router 常见路径
- JS 中的 `path` / `route` / `redirect` / `children` 字段
- hash 路由，例如 `#/dashboard`
- history 路由，例如 `/admin/user`
- 菜单 DOM 文本和点击行为
- localStorage 中的菜单配置
- 接口返回的菜单数据

### 自动交互策略

优先记录并谨慎点击：

- 菜单
- 侧边栏
- 顶部导航
- Tab
- 展开按钮
- 搜索按钮
- 分页
- 详情按钮
- 编辑按钮，但不提交
- 查看按钮

禁止或谨慎点击：

- 删除
- 提交
- 保存
- 确认
- 支付
- 注销
- 重置
- 下线
- 停用
- 发布
- 审批

遇到危险按钮时，只记录，不点击。

## 页面状态保存

每访问一个页面，需要保存：

```json
{
  "url": "当前 URL",
  "route": "SPA 路由",
  "title": "页面标题",
  "html_file": "保存的 HTML 文件",
  "screenshot_file": "截图文件",
  "js_files": [],
  "api_requests": [],
  "discovered_links": [],
  "clicked_elements": []
}
```

## 输出

最终输出：

- `crawl-report.json`
- `routes.json`
- `resources.json`
- `network.jsonl`
- `errors.log`

## LLM 决策点

以下判断不要写死在代码中，应交给 LLM：

1. 哪些按钮值得点击
2. 哪些按钮存在业务风险
3. 哪些页面属于同一功能模块
4. 哪些路由值得继续深入
5. 哪些 network 请求是 API，而不是静态资源
6. 哪些接口可能是菜单接口、权限接口、用户信息接口
