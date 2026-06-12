import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2));

function readConfig() {
  const cliHeaders = []
    .concat(args.header || [])
    .filter(Boolean)
    .map(parseHeader)
    .filter(Boolean);

  if (args.config) {
    return normalizeConfig(JSON.parse(fs.readFileSync(args.config, 'utf-8')), cliHeaders);
  }
  return normalizeConfig({
    target_url: args.url,
    output_dir: args.output || 'workspace/raw',
    auth: {
      enabled: Boolean(args.auth || args.cookie || cliHeaders.length),
      type: args.auth ? 'storageState' : args.cookie ? 'cookie' : cliHeaders.length ? 'header' : 'none',
      storageState: args.auth || '',
      cookies: parseCookieHeader(args.cookie || ''),
      headers: Object.fromEntries(cliHeaders)
    },
    crawl: {
      max_pages: Number(args.maxPages || 100),
      crawl_depth: Number(args.depth || 3),
      same_origin_only: args.sameOrigin !== 'false',
      headless: args.headless === 'true',
      timeout: Number(args.timeout || 60000),
      save_screenshot: args.screenshot !== 'false',
      dangerous_keywords: ['删除', '提交', '保存', '确认', '支付', '注销', '重置', '下线', '停用', '发布', '审批', 'delete', 'submit', 'save', 'confirm', 'logout', 'reset', 'disable', 'publish', 'approve']
    }
  }, cliHeaders);
}

const config = readConfig();
if (!config.target_url) {
  console.error('Missing target_url. Use --url https://example.com or --config config/example.config.json');
  process.exit(1);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sha(input) {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

function safeName(input, suffix) {
  return `${sha(input)}${suffix}`;
}

function writeText(filePath, content) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content, 'utf-8');
}

function parseHeader(raw) {
  const text = String(raw || '');
  const index = text.indexOf(':');
  if (index <= 0) return null;
  return [text.slice(0, index).trim(), text.slice(index + 1).trim()];
}

function parseCookieHeader(raw) {
  if (!raw) return [];
  return String(raw)
    .split(';')
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => {
      const index = item.indexOf('=');
      if (index <= 0) return null;
      return { name: item.slice(0, index).trim(), value: item.slice(index + 1).trim() };
    })
    .filter(Boolean);
}

function normalizeConfig(input, cliHeaders = []) {
  const legacyDangerous = input.dangerous_keywords || [];
  const crawl = {
    max_pages: Number(input.crawl?.max_pages ?? input.max_pages ?? 100),
    crawl_depth: Number(input.crawl?.crawl_depth ?? input.crawl_depth ?? 3),
    same_origin_only: input.crawl?.same_origin_only ?? input.same_origin_only ?? true,
    headless: input.crawl?.headless ?? input.headless ?? false,
    timeout: Number(input.crawl?.timeout ?? input.timeout ?? 60000),
    save_screenshot: input.crawl?.save_screenshot ?? input.save_screenshot ?? true,
    dangerous_keywords: input.crawl?.dangerous_keywords || legacyDangerous || []
  };

  if (!crawl.dangerous_keywords.length) {
    crawl.dangerous_keywords = ['删除', '提交', '保存', '确认', '支付', '注销', '重置', '下线', '停用', '发布', '审批', 'delete', 'submit', 'save', 'confirm', 'logout', 'reset', 'disable', 'publish', 'approve'];
  }

  const auth = {
    enabled: Boolean(input.auth?.enabled ?? input.auth_state),
    type: input.auth?.type || (input.auth_state ? 'storageState' : 'none'),
    storageState: input.auth?.storageState || input.auth_state || '',
    cookies: input.auth?.cookies || [],
    headers: { ...(input.auth?.headers || {}) }
  };

  for (const [key, value] of cliHeaders) auth.headers[key] = value;
  if (Object.keys(auth.headers).length || auth.cookies.length || auth.storageState) auth.enabled = true;

  return {
    ...input,
    target_url: input.target_url,
    output_dir: input.output_dir || 'workspace/raw',
    auth,
    crawl,
    external_js: input.external_js || {}
  };
}

function buildCookieObjects(cookies, targetUrl) {
  const url = new URL(targetUrl);
  return cookies.map(cookie => ({
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain || url.hostname,
    path: cookie.path || '/',
    httpOnly: Boolean(cookie.httpOnly),
    secure: cookie.secure ?? url.protocol === 'https:',
    sameSite: cookie.sameSite || 'Lax'
  }));
}

function appendJsonl(filePath, obj) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, JSON.stringify(obj) + '\n');
}

function isLikelyDangerous(text, keywords) {
  const lower = String(text || '').toLowerCase();
  return keywords.some(k => lower.includes(String(k).toLowerCase()));
}

async function collectClickableElements(page, dangerousKeywords) {
  return await page.$$eval('a,button,[role="button"],[role="menuitem"],[class*="menu"],[class*="tab"]', (els, dangerousKeywords) => {
    return els.slice(0, 300).map((el, index) => {
      const text = (el.innerText || el.textContent || '').trim().slice(0, 80);
      const href = el.href || el.getAttribute('href') || '';
      const selectorHint = el.id ? `#${el.id}` : el.className ? String(el.className).split(' ').slice(0, 3).join('.') : el.tagName.toLowerCase();
      const lower = text.toLowerCase();
      const dangerous = dangerousKeywords.some(k => lower.includes(String(k).toLowerCase()));
      return { index, tag: el.tagName.toLowerCase(), text, href, selectorHint, dangerous };
    }).filter(x => x.text || x.href);
  }, dangerousKeywords);
}

async function main() {
  const outputDir = config.output_dir || 'workspace/raw';
  ensureDir(`${outputDir}/pages`);
  ensureDir(`${outputDir}/js`);
  ensureDir(`${outputDir}/sourcemaps`);
  ensureDir(`${outputDir}/network`);
  ensureDir(`${outputDir}/screenshots`);

  const resources = [];
  const routes = [];
  const errors = [];
  const networkLogPath = `${outputDir}/network/network.jsonl`;

  const browser = await chromium.launch({ headless: Boolean(config.crawl.headless) });
  const contextOptions = { viewport: { width: 1440, height: 1000 } };
  if (config.auth.enabled && config.auth.type === 'storageState' && config.auth.storageState) {
    contextOptions.storageState = config.auth.storageState;
  }
  const context = await browser.newContext(contextOptions);
  if (config.auth.enabled && Object.keys(config.auth.headers || {}).length) {
    await context.setExtraHTTPHeaders(config.auth.headers);
  }
  if (config.auth.enabled && (config.auth.cookies || []).length) {
    await context.addCookies(buildCookieObjects(config.auth.cookies, config.target_url));
  }
  const page = await context.newPage();

  page.on('response', async response => {
    try {
      const request = response.request();
      const url = response.url();
      const resourceType = request.resourceType();
      const method = request.method();
      const status = response.status();
      const contentType = response.headers()['content-type'] || '';

      const baseRecord = {
        url,
        method,
        status,
        resourceType,
        contentType,
        requestHeaders: request.headers(),
        postData: request.postData(),
        responseHeaders: response.headers(),
        pageUrl: page.url(),
        timestamp: new Date().toISOString()
      };

      if (resourceType === 'xhr' || resourceType === 'fetch' || contentType.includes('application/json')) {
        const record = { ...baseRecord };
        try {
          const body = await response.text();
          record.responseBodySample = body.slice(0, 20000);
        } catch {
          record.responseBodySample = null;
        }
        appendJsonl(networkLogPath, record);
      }

      if (resourceType === 'script' || contentType.includes('javascript') || url.endsWith('.js')) {
        const body = await response.text();
        const filename = safeName(url, '.js');
        writeText(`${outputDir}/js/${filename}`, body);
        resources.push({ type: 'script', url, file: filename, size: body.length, pageUrl: page.url() });
      }

      if (url.endsWith('.map')) {
        const body = await response.text();
        const filename = safeName(url, '.map');
        writeText(`${outputDir}/sourcemaps/${filename}`, body);
        resources.push({ type: 'sourcemap', url, file: filename, size: body.length, pageUrl: page.url() });
      }
    } catch (e) {
      errors.push(`[response-error] ${String(e)}`);
    }
  });

  await page.goto(config.target_url, { waitUntil: 'networkidle', timeout: config.crawl.timeout });

  const htmlName = safeName(page.url(), '.html');
  writeText(`${outputDir}/pages/${htmlName}`, await page.content());

  let screenshotFile = '';
  if (config.crawl.save_screenshot) {
    screenshotFile = `${outputDir}/screenshots/${safeName(page.url(), '.png')}`;
    await page.screenshot({ path: screenshotFile, fullPage: true });
  }

  const links = await page.$$eval('a[href]', els => els.map(a => ({ text: (a.innerText || '').trim(), href: a.href })));
  const clickables = await collectClickableElements(page, config.crawl.dangerous_keywords || []);

  routes.push({
    url: page.url(),
    title: await page.title(),
    html_file: htmlName,
    screenshot_file: screenshotFile,
    discovered_links: links,
    clickable_elements: clickables,
    clicked_elements: [],
    note: 'MVP crawler records clickable candidates but does not click automatically. Let LLM decide safe next actions.'
  });

  writeText(`${outputDir}/crawl-report.json`, JSON.stringify({
    targetUrl: config.target_url,
    finalUrl: page.url(),
    title: await page.title(),
    resourcesCount: resources.length,
    routesCount: routes.length,
    authEnabled: config.auth.enabled,
    authType: config.auth.enabled ? config.auth.type : 'none'
  }, null, 2));
  writeText(`${outputDir}/resources.json`, JSON.stringify(resources, null, 2));
  writeText(`${outputDir}/routes.json`, JSON.stringify(routes, null, 2));
  writeText(`${outputDir}/errors.log`, errors.join('\n'));

  await browser.close();
  console.log(`Crawl finished. Output: ${outputDir}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
