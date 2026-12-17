// Проверка согласованности импортов/экспортов во всех ES-модулях игры.
// Ловит рассинхроны вида "импортируют X, но он не экспортируется" — то,
// что node --check и smoke-тест боевой логики не видят.
// Запуск: node tests/imports.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const jsRoot = join(root, 'js');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(jsRoot);
const exportsOf = new Map();

// Собираем экспорты каждого файла
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      const as = t.split(/\s+as\s+/);
      names.add((as[1] || as[0]).trim());
    }
  }
  if (/export\s+default/.test(src)) names.add('default');
  exportsOf.set(resolve(f), names);
}

let problems = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s+(?:\*\s+as\s+([\w$]+|\{[^}]*\})|([\w$]+))?\s*(?:[\w$]*\s+from\s+)?['"]([^'"]+)['"]/g)) {
    const spec = m[3];
    if (!spec.startsWith('.')) continue; // bare-спеки (three) пропускаем
    const target = resolve(dirname(f), spec);
    if (!exportsOf.has(target)) {
      console.error(`MISSING MODULE: ${f} -> ${spec}`);
      problems++;
      continue;
    }
    const clause = m[1];
    if (clause && clause.trim().startsWith('{')) {
      for (const part of clause.slice(1, -1).split(',')) {
        const t = part.trim();
        if (!t) continue;
        const orig = t.split(/\s+as\s+/)[0].trim();
        if (!exportsOf.get(target).has(orig)) {
          console.error(`MISSING EXPORT: ${f} импортирует "${orig}" из ${spec}, но там его нет`);
          problems++;
        }
      }
    }
  }
}

if (problems) {
  console.error(`\nIMPORT CHECK FAILED: ${problems} проблем`);
  process.exit(1);
}
console.log(`IMPORT CHECK PASSED: ${files.length} файлов, все именованные импорты согласованы с экспортами`);
