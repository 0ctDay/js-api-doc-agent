import fs from 'fs';
import path from 'path';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2));
const inputFile = args.input || 'workspace/output/api-inventory.json';
const yamlOutput = args.output || 'workspace/output/openapi.yaml';
const jsonOutput = args.json || yamlOutput.replace(/\.ya?ml$/i, '.json');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readInventory(file) {
  if (!fs.existsSync(file)) {
    return { apis: [], target: '', title: 'Recovered API', version: '1.0.0' };
  }
  const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
  return Array.isArray(data) ? { apis: data } : data;
}

function toOperationId(method, apiPath, fallback) {
  if (fallback) return String(fallback).replace(/[^a-zA-Z0-9_]/g, '_');
  const clean = apiPath.replace(/[{}]/g, '').split('/').filter(Boolean).map(part => part.replace(/[^a-zA-Z0-9]/g, ' '));
  const name = clean.map((part, index) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const joined = words.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('');
    return index === 0 ? joined.charAt(0).toLowerCase() + joined.slice(1) : joined;
  }).join('');
  return `${method.toLowerCase()}${name.charAt(0).toUpperCase()}${name.slice(1)}` || `${method.toLowerCase()}Operation`;
}

function inferSchema(params, location) {
  const properties = {};
  const required = [];
  for (const param of params.filter(item => (item.in || item.location || 'query') === location)) {
    properties[param.name] = {
      type: param.type || 'string',
      description: param.description || param.desc || ''
    };
    if (param.example !== undefined) properties[param.name].example = param.example;
    if (param.required) required.push(param.name);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

function buildOpenApi(inventory) {
  const apis = inventory.apis || [];
  const serverUrl = inventory.target || inventory.server || '';
  const doc = {
    openapi: inventory.openapi_version || '3.0.3',
    info: {
      title: inventory.title || 'Recovered API',
      description: inventory.description || '通过 JS API Doc Agent 自动分析生成的 API 文档。',
      version: inventory.version || '1.0.0'
    },
    servers: serverUrl ? [{ url: serverUrl, description: '目标环境' }] : [],
    tags: [],
    paths: {},
    components: {
      schemas: {
        BaseResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', description: '是否成功' },
            code: { type: 'integer', description: '状态码' },
            msg: { type: 'string', description: '提示信息' },
            message: { type: 'string', description: '提示信息' },
            data: { type: 'object', description: '响应数据' }
          }
        }
      },
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'session' }
      }
    }
  };

  const tags = new Set();
  for (const api of apis) {
    const method = String(api.method || 'GET').toLowerCase();
    const apiPath = api.path || api.url || '/unknown';
    const moduleName = api.module || api.tag || 'default';
    tags.add(moduleName);
    doc.paths[apiPath] ||= {};

    const params = api.params || api.parameters || [];
    const queryParams = params.filter(param => (param.in || param.location || 'query') === 'query');
    const bodyParams = params.filter(param => ['body', 'data'].includes(param.in || param.location || 'query'));
    const headers = params.filter(param => (param.in || param.location) === 'header');

    const operation = {
      tags: [moduleName],
      summary: api.name || api.summary || `${method.toUpperCase()} ${apiPath}`,
      description: api.description || [
        api.name || `${method.toUpperCase()} ${apiPath}`,
        '',
        '## 证据',
        api.source ? JSON.stringify(api.source, null, 2) : '未提供证据详情。',
        '',
        `置信度: ${api.confidence ?? 'unknown'}`
      ].join('\n'),
      operationId: toOperationId(method, apiPath, api.operationId || api.operation_id),
      parameters: [
        ...queryParams.map(param => ({
          name: param.name,
          in: 'query',
          required: Boolean(param.required),
          description: param.description || '',
          schema: { type: param.type || 'string' }
        })),
        ...headers.map(param => ({
          name: param.name,
          in: 'header',
          required: Boolean(param.required),
          description: param.description || '',
          schema: { type: param.type || 'string' }
        }))
      ],
      responses: {
        '200': {
          description: '请求成功',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/BaseResponse' }
            }
          }
        }
      },
      security: api.auth?.required === false ? [] : [{ bearerAuth: [] }]
    };

    if (bodyParams.length || api.body) {
      operation.requestBody = {
        required: bodyParams.some(param => param.required),
        content: {
          'application/json': {
            schema: api.body?.schema || inferSchema(bodyParams, 'body')
          }
        }
      };
    }

    doc.paths[apiPath][method] = operation;
  }

  doc.tags = [...tags].map(name => ({ name, description: `${name} 相关接口` }));
  return doc;
}

function yamlScalar(value, indent) {
  if (value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const text = String(value);
  if (text.includes('\n')) {
    const pad = ' '.repeat(indent + 2);
    return `|\n${text.split('\n').map(line => `${pad}${line}`).join('\n')}`;
  }
  if (!text || /[:#\[\]{}&*!|>'"%@`]/.test(text)) return JSON.stringify(text);
  return text;
}

function toYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    return value.map(item => {
      if (typeof item === 'object' && item !== null) {
        return `${pad}- ${toYaml(item, indent + 2).trimStart()}`;
      }
      return `${pad}- ${yamlScalar(item, indent)}`;
    }).join('\n');
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value);
    if (!entries.length) return '{}';
    return entries.map(([key, item]) => {
      const safeKey = /^[a-zA-Z0-9_.\/{}-]+$/.test(key) ? key : JSON.stringify(key);
      if (typeof item === 'object' && item !== null && !(Array.isArray(item) && !item.length)) {
        return `${pad}${safeKey}:\n${toYaml(item, indent + 2)}`;
      }
      return `${pad}${safeKey}: ${toYaml(item, indent + 2).trimStart()}`;
    }).join('\n');
  }
  return yamlScalar(value, indent);
}

const inventory = readInventory(inputFile);
const openapi = buildOpenApi(inventory);
ensureDir(path.dirname(yamlOutput));
fs.writeFileSync(yamlOutput, `${toYaml(openapi)}\n`, 'utf-8');
fs.writeFileSync(jsonOutput, JSON.stringify(openapi, null, 2), 'utf-8');
console.log(`Generated OpenAPI files: ${yamlOutput}, ${jsonOutput}`);
