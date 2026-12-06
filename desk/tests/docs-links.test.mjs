import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/* Documento que aponta para arquivo que não existe mais é o jeito mais barato
   de um agente se perder: este teste troca a revisão manual dos ponteiros. Vale
   para os links relativos do Markdown e para caminhos do repo entre crases
   (`desk/...`, `core/...`, `docs/...`). O CHANGELOG é registro e fica de fora. */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.runtime', 'dist', 'fixtures']);
const SKIP_FILES = new Set(['CHANGELOG.md']);
const REPO_ROOTS = ['desk', 'core', 'docs', 'site', 'visual-check', '.github', '.githooks'];
/* Saída de execução ou de build: existe na máquina de quem rodou, não no git. */
const GENERATED = /(^|\/)(\.runtime|\.update-manifest\.json|artifacts|node_modules|dist|windows)(\/|$)/;

function markdownFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) markdownFiles(full, out);
    else if (entry.name.endsWith('.md') && !SKIP_FILES.has(entry.name)) out.push(full);
  }
  return out;
}

function brokenRefs(file, text) {
  const broken = [];
  const rel = path.relative(ROOT, file);
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const clean = target.split('#')[0];
    if (clean && !GENERATED.test(clean) && !fs.existsSync(path.resolve(path.dirname(file), clean))) {
      broken.push(`${rel}: link para ${target}`);
    }
  }
  /* ADR é registro datado: cita o código do tempo em que a decisão foi tomada. */
  if (rel.startsWith(path.join('docs', 'adr'))) return broken;
  for (const [, ref] of text.matchAll(/`((?:desk|core|docs|site|visual-check|\.github|\.githooks)\/[^`\s]+)`/g)) {
    if (/[*<>{}$|,]|\.\.\.|…/.test(ref) || GENERATED.test(ref)) continue;
    const clean = ref.replace(/[.:;]+$/, '').replace(/[:#?].*$/, '');
    if (!fs.existsSync(path.join(ROOT, clean))) broken.push(`${rel}: caminho ${ref}`);
  }
  return broken;
}

test('ponteiros dos documentos apontam para arquivos que existem', (t) => {
  // Instalação por zip não carrega docs/: só confere num clone.
  if (!fs.existsSync(path.join(ROOT, 'docs'))) return t.skip('sem docs/ nesta instalação');
  const roots = [ROOT, ...REPO_ROOTS.map((d) => path.join(ROOT, d))].filter((d) => fs.existsSync(d));
  const files = new Set();
  for (const d of roots) {
    if (d === ROOT) fs.readdirSync(ROOT).filter((f) => f.endsWith('.md') && !SKIP_FILES.has(f)).forEach((f) => files.add(path.join(ROOT, f)));
    else markdownFiles(d).forEach((f) => files.add(f));
  }
  const broken = [...files].flatMap((f) => brokenRefs(f, fs.readFileSync(f, 'utf8')));
  assert.deepEqual(broken, [], `Ponteiros quebrados (apague a frase ou aponte para o arquivo certo):\n${broken.join('\n')}`);
});
