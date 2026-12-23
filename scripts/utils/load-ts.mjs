import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function resolveFile(specifier, fromDir) {
  const base = path.resolve(fromDir, specifier);
  const candidates = [base, `${base}.ts`, `${base}.mjs`, `${base}.js`, path.join(base, 'index.ts')];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  throw new Error(`Cannot resolve ${specifier} from ${fromDir}`);
}

/**
 * Load a small TypeScript module from Node scripts (token check, i18n check,
 * budget check) without adding a runtime dependency.
 */
export function loadTsModule(filePath) {
  const cache = new Map();
  const load = (resolved) => {
    if (cache.has(resolved)) {
      return cache.get(resolved).exports;
    }
    const source = fs.readFileSync(resolved, 'utf8');
    const output = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: resolved,
    }).outputText;
    const module = { exports: {} };
    cache.set(resolved, module);
    const dir = path.dirname(resolved);
    const localRequire = (specifier) => {
      if (!specifier.startsWith('.')) {
        throw new Error(`External import "${specifier}" is not supported in ${resolved}`);
      }
      return load(resolveFile(specifier, dir));
    };
    const fn = new Function('module', 'exports', 'require', output);
    fn(module, module.exports, localRequire);
    return module.exports;
  };
  return load(path.resolve(filePath));
}
