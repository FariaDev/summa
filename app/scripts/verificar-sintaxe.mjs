// @ts-check
/* Sintaxe do porte — equivalente ao `check` fiel
   (desk/tests/syntax-check.mjs): compila (sem executar) todo .mjs/.js/.cjs
   do porte com vm.Script/vm.SourceTextModule e falha no primeiro erro
   de parse. Escopo adaptado ao que o porte mantém: raiz, scripts/,
   tests/, testes-fakes/, testes-janela/, updater-teste/, src/ (recursivo),
   os shims soltos de casca-real/ e casca-real/src, que o redesenho muda e a
   fidelidade não cobre mais por inteiro.
   Diferença consciente do fiel: sem workers — lá são ~1,5 mil arquivos
   e o custo era um `node --check` por arquivo; aqui o parse em processo
   cobre o escopo em menos de um segundo. `[raiz]` por argumento é a
   superfície do teste deste script. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const RAIZ = process.argv[2] ? path.resolve(process.argv[2]) : path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REEXEC = 'SUMMA_NATIVO_SYNTAX_CHECK_REEXEC';

/** Parse sem executar: .cjs via vm.Script (com o embrulho do loader fiel), demais via SourceTextModule. @param {string} arquivo @param {string} codigo */
function parseSyntax(arquivo, codigo) {
  if (arquivo.endsWith('.cjs')) {
    try {
      new vm.Script(codigo, {filename: arquivo});
    } catch (error) {
      if (!/Illegal return statement/.test(/** @type {Error} */ (error).message)) throw error;
      new vm.Script(`(function(){\n${codigo.replace(/^#!.*(?:\r?\n|$)/, '\n')}\n})`, {filename: arquivo});
    }
    return;
  }
  new vm.SourceTextModule(codigo, {identifier: arquivo});
}

/** Coleta os arquivos do escopo, pulando pasta ausente (raiz parcial do teste). @returns {string[]} */
function coletarArquivos() {
  const arquivos = [];
  const escopo = [
    {dir: RAIZ, recursivo: false},
    {dir: path.join(RAIZ, 'scripts'), recursivo: true},
    {dir: path.join(RAIZ, 'tests'), recursivo: false},
    {dir: path.join(RAIZ, 'testes-fakes'), recursivo: false},
    {dir: path.join(RAIZ, 'testes-janela'), recursivo: false},
    {dir: path.join(RAIZ, 'updater-teste'), recursivo: false},
    {dir: path.join(RAIZ, 'src'), recursivo: true},
    {dir: path.join(RAIZ, 'casca-real'), recursivo: false},
    {dir: path.join(RAIZ, 'casca-real', 'src'), recursivo: true},
  ];
  for (const {dir, recursivo} of escopo) {
    if (!fs.existsSync(dir)) continue;
    const pilha = [dir];
    while (pilha.length) {
      const atual = /** @type {string} */ (pilha.pop());
      for (const entrada of fs.readdirSync(atual, {withFileTypes: true})) {
        const abs = path.join(atual, entrada.name);
        if (entrada.isDirectory()) {
          if (recursivo) pilha.push(abs);
        } else if (entrada.isFile() && /\.(cjs|mjs|js)$/.test(entrada.name)) arquivos.push(abs);
      }
    }
  }
  return arquivos.sort();
}

/* `vm.SourceTextModule` exige --experimental-vm-modules; sem a flag o próprio
   processo se relança uma vez com ela, como no syntax-check fiel. */
function garantirVmModules() {
  if (typeof vm.SourceTextModule === 'function') return;
  if (process.env[REEXEC] === '1') {
    console.error('check: vm.SourceTextModule indisponível mesmo com --experimental-vm-modules (Node ≥ 22.18?).');
    process.exit(1);
  }
  const child = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', '--no-warnings', fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    {stdio: 'inherit', env: {...process.env, [REEXEC]: '1'}},
  );
  process.exit(child.status ?? 1);
}

garantirVmModules();
const arquivos = coletarArquivos();
const falhas = [];
for (const arquivo of arquivos) {
  try {
    parseSyntax(arquivo, fs.readFileSync(arquivo, 'utf8'));
  } catch (error) {
    falhas.push({arquivo, erro: String(/** @type {Error} */ (error).stack || error).trim()});
  }
}
for (const falha of falhas) console.error(`${path.relative(RAIZ, falha.arquivo)}: ${falha.erro}`);
if (falhas.length) {
  console.error(`check: ${falhas.length} arquivo(s) com erro de sintaxe.`);
  process.exit(1);
}
console.log(`check: sintaxe ok em ${arquivos.length} arquivos.`);
