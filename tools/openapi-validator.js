import fs from 'fs';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2));
const inputFile = args.input || 'workspace/output/openapi.yaml';

function requirePattern(text, pattern, message) {
  if (!pattern.test(text)) throw new Error(message);
}

if (!fs.existsSync(inputFile)) {
  console.error(`OpenAPI file not found: ${inputFile}`);
  process.exit(1);
}

try {
  const text = fs.readFileSync(inputFile, 'utf-8');
  if (inputFile.endsWith('.json')) {
    const doc = JSON.parse(text);
    if (!doc.openapi || !doc.info || !doc.paths || !doc.components) {
      throw new Error('Missing required OpenAPI fields: openapi, info, paths, components');
    }
  } else {
    requirePattern(text, /^openapi:\s*3\.0\./m, 'Missing OpenAPI 3.0 version');
    requirePattern(text, /^info:/m, 'Missing info section');
    requirePattern(text, /^paths:/m, 'Missing paths section');
    requirePattern(text, /^components:/m, 'Missing components section');
  }
  console.log(`OpenAPI validation passed: ${inputFile}`);
} catch (error) {
  console.error(`OpenAPI validation failed: ${error.message}`);
  process.exit(1);
}
