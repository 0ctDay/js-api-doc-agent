import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2));
const inputDir = args.input || 'workspace/raw/js';
const outputDir = args.output || 'workspace/filtered';

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function sha(content) { return crypto.createHash('sha256').update(content).digest('hex'); }
function copy(src, dst) { ensureDir(path.dirname(dst)); fs.copyFileSync(src, dst); }

const libraryNameHints = [/vendor/i, /chunk-vendors/i, /runtime/i, /polyfill/i, /react/i, /vue/i, /element/i, /antd/i, /echarts/i, /lodash/i, /moment/i, /core-js/i];
const businessNameHints = [/app/i, /main/i, /index/i, /login/i, /user/i, /system/i, /admin/i, /permission/i, /dashboard/i, /router/i, /api/i, /request/i, /service/i, /store/i];
const apiKeywords = ['/api/', 'baseURL', 'axios.create', 'fetch(', 'XMLHttpRequest', 'request({', 'service({', 'url:', 'method:', 'params:', 'data:', 'headers:', 'Authorization', 'token', 'router', 'routes', 'permission', 'menu', 'role', 'login', 'logout'];
const frameworkKeywords = ['React', 'Vue', 'Angular', 'lodash', 'moment', 'dayjs', 'webpackJsonp', '__webpack_require__', 'regeneratorRuntime', 'core-js', 'ElementPlus', 'Ant Design', 'echarts'];

function classify(fileName, content) {
  let scoreBusiness = 0;
  let scoreLibrary = 0;
  for (const re of libraryNameHints) if (re.test(fileName)) scoreLibrary += 3;
  for (const re of businessNameHints) if (re.test(fileName)) scoreBusiness += 2;
  for (const k of apiKeywords) if (content.includes(k)) scoreBusiness += 2;
  for (const k of frameworkKeywords) if (content.includes(k)) scoreLibrary += 1;
  if (content.length > 800000 && scoreBusiness < 4) scoreLibrary += 2;

  let classification = 'uncertain';
  if (scoreBusiness >= scoreLibrary + 2) classification = 'business';
  else if (scoreLibrary >= scoreBusiness + 3) classification = 'library';

  return {
    classification,
    scoreBusiness,
    scoreLibrary,
    containsApiKeywords: apiKeywords.filter(k => content.includes(k)).slice(0, 30),
    containsFrameworkKeywords: frameworkKeywords.filter(k => content.includes(k)).slice(0, 30),
    confidence: classification === 'uncertain' ? 0.45 : Math.min(0.9, 0.55 + Math.abs(scoreBusiness - scoreLibrary) * 0.05)
  };
}

function main() {
  ensureDir(`${outputDir}/business-js`);
  ensureDir(`${outputDir}/library-js`);
  ensureDir(`${outputDir}/uncertain-js`);

  const files = fs.existsSync(inputDir) ? fs.readdirSync(inputDir).filter(f => f.endsWith('.js')) : [];
  const report = [];

  for (const file of files) {
    const src = path.join(inputDir, file);
    const content = fs.readFileSync(src, 'utf-8');
    const result = classify(file, content);
    const dstDir = result.classification === 'business' ? 'business-js' : result.classification === 'library' ? 'library-js' : 'uncertain-js';
    copy(src, path.join(outputDir, dstDir, file));
    report.push({ file, size: content.length, hash: sha(content), ...result });
  }

  fs.writeFileSync(path.join(outputDir, 'filter-report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(outputDir, 'filter-report.md'), renderMarkdown(report));
  console.log(`Classified ${files.length} JS files. Output: ${outputDir}`);
}

function renderMarkdown(report) {
  const lines = ['# JS 过滤报告', '', '| 文件 | 分类 | 置信度 | 业务分 | 库分 | 命中 API 关键词 |', '|---|---|---:|---:|---:|---|'];
  for (const item of report) {
    lines.push(`| ${item.file} | ${item.classification} | ${item.confidence.toFixed(2)} | ${item.scoreBusiness} | ${item.scoreLibrary} | ${item.containsApiKeywords.join(', ')} |`);
  }
  lines.push('', '> 注意：该报告是规则初筛结果。最终分类应由 LLM 根据 `skills/js-library-filter.md` 进行二次判断。');
  return lines.join('\n');
}

main();
