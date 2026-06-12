import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2));
const inputDir = args.input || 'workspace/raw';
const outputDir = args.output || inputDir;
const configPath = args.config || 'config/example.config.json';
const config = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf-8')) : {};
const externalConfig = config.external_js || {};
const maxDepth = Number(args.depth || externalConfig.max_depth || 3);
const maxFiles = Number(args.maxFiles || externalConfig.max_files || 50);
const timeout = Number(args.timeout || externalConfig.timeout || 30000);
const allowedDomains = new Set([].concat(args.allow || externalConfig.allowed_domains || []).filter(Boolean));
const blockedDomains = new Set([].concat(args.block || externalConfig.blocked_domains || []).filter(Boolean));
const extensions = externalConfig.file_extensions || ['.js', '.mjs', '.cjs'];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sha(input) {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

function extractRootDomain(hostname) {
  const parts = String(hostname || '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  return parts.slice(-2).join('.');
}

function isBlocked(domain) {
  return [...blockedDomains].some(blocked => domain === blocked || domain.endsWith(`.${blocked}`));
}

function relatedReason(targetDomain, externalDomain) {
  if (!externalDomain || isBlocked(externalDomain)) return '';
  if (targetDomain === externalDomain) return '完全匹配';
  if (extractRootDomain(targetDomain) === extractRootDomain(externalDomain)) return '同主域名';
  if (allowedDomains.has(externalDomain)) return '允许域名';
  if (/^(api|cdn|static|assets)\./i.test(externalDomain)) return '常见关联子域名';
  return '';
}

function extractScriptUrls(text, baseUrl) {
  const found = new Set();
  const patterns = [
    /<script[^>]+src=["']([^"']+)["']/gi,
    /(?:import|from)\s*["']([^"']+\.(?:js|mjs|cjs)(?:\?[^"']*)?)["']/gi,
    /import\(\s*["']([^"']+\.(?:js|mjs|cjs)(?:\?[^"']*)?)["']\s*\)/gi,
    /["'](https?:\/\/[^"']+\.(?:js|mjs|cjs)(?:\?[^"']*)?)["']/gi
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      try {
        found.add(new URL(match[1], baseUrl).href);
      } catch {
        // Ignore malformed script references.
      }
    }
  }
  return [...found].filter(url => extensions.some(ext => new URL(url).pathname.endsWith(ext)));
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function seedUrls() {
  const targetUrl = config.target_url || args.url || '';
  const resources = readJson(path.join(inputDir, 'resources.json'), []);
  const pagesDir = path.join(inputDir, 'pages');
  const seeds = new Set(resources.filter(item => item.url).map(item => item.url));
  if (fs.existsSync(pagesDir)) {
    for (const file of fs.readdirSync(pagesDir).filter(name => name.endsWith('.html'))) {
      const html = fs.readFileSync(path.join(pagesDir, file), 'utf-8');
      for (const url of extractScriptUrls(html, targetUrl)) seeds.add(url);
    }
  }
  return { targetUrl, urls: [...seeds] };
}

async function main() {
  const { targetUrl, urls } = seedUrls();
  if (!targetUrl) {
    console.error('Missing target URL. Set config.target_url or pass --url.');
    process.exit(1);
  }

  const targetDomain = new URL(targetUrl).hostname;
  const jsDir = path.join(outputDir, 'js');
  ensureDir(jsDir);

  const queue = urls.map(url => ({ url, depth: 0, parentUrl: targetUrl }));
  const visited = new Set();
  const results = [];

  while (queue.length && results.length < maxFiles) {
    const item = queue.shift();
    if (visited.has(item.url) || item.depth > maxDepth) continue;
    visited.add(item.url);

    const domain = new URL(item.url).hostname;
    const reason = relatedReason(targetDomain, domain);
    if (!reason) continue;

    try {
      const body = await fetchText(item.url);
      const file = `${sha(item.url)}.js`;
      fs.writeFileSync(path.join(jsDir, file), body, 'utf-8');
      const references = extractScriptUrls(body, item.url);
      results.push({
        source: domain === targetDomain ? 'same-origin' : 'external',
        url: item.url,
        domain,
        related_reason: reason,
        depth: item.depth,
        parent_url: item.parentUrl,
        file,
        size: body.length,
        references
      });

      for (const ref of references) {
        if (!visited.has(ref)) queue.push({ url: ref, depth: item.depth + 1, parentUrl: item.url });
      }
    } catch (error) {
      results.push({
        source: 'external',
        url: item.url,
        domain,
        related_reason: reason,
        depth: item.depth,
        parent_url: item.parentUrl,
        error: String(error.message || error)
      });
    }
  }

  fs.writeFileSync(path.join(outputDir, 'external-js-report.json'), JSON.stringify(results, null, 2));
  console.log(`External JS analysis finished. Saved ${results.filter(item => item.file).length} files. Output: ${outputDir}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
