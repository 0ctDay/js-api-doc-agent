import fs from 'fs';
import path from 'path';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2));
const inputDir = args.input || 'workspace/filtered/business-js';
const outputFile = args.output || 'workspace/output/chunks.jsonl';
const chunkSize = Number(args.chunkSize || 12000);
const overlap = Number(args.overlap || 800);

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

function chunkText(text, size, overlapSize) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(text.length, start + size);
    chunks.push({ start, end, text: text.slice(start, end) });
    if (end === text.length) break;
    start = Math.max(0, end - overlapSize);
  }
  return chunks;
}

function main() {
  ensureDir(path.dirname(outputFile));
  fs.writeFileSync(outputFile, '');
  const files = fs.existsSync(inputDir) ? fs.readdirSync(inputDir).filter(f => f.endsWith('.js')) : [];
  let total = 0;
  for (const file of files) {
    const content = fs.readFileSync(path.join(inputDir, file), 'utf-8');
    const chunks = chunkText(content, chunkSize, overlap);
    chunks.forEach((chunk, index) => {
      fs.appendFileSync(outputFile, JSON.stringify({ file, chunkIndex: index, start: chunk.start, end: chunk.end, text: chunk.text }) + '\n');
      total += 1;
    });
  }
  console.log(`Generated ${total} chunks from ${files.length} files: ${outputFile}`);
}

main();
