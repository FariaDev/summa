// @ts-check
/* Portão de provas Bend do porte — espelho de `core/proof.mjs` da 1.5.3
   (o `test:proof` fiel), com o mesmo comportamento de saída:
     1. varredura anti-escape (`@unsafe`, def estrangeira, import por
        string) sobre as fontes Bend — antes do bend e mesmo sem ele;
     2. guarda de deriva do porte: todo `generated/<módulo>.core.js`
        carregado exige o `<módulo>.bend` vendored ao lado das provas —
        artefato novo sem fonte = prova velha provando nada;
     3. `bend PROOF.bend`: sem bend instalado, avisa e sai 0 (pulo
        tolerante, como no fiel); com bend, sai com o status dele.
        Exceção do CI: com `REQUIRE_BEND=1` a ausência reprova (o
        workflow instala a toolchain pinada e tem de provar Bend de
        verdade). `BEND_BIN` pode apontar para um executável `bend`
        ou para o `bend2/main.ts` pinado, que roda via `BUN_BIN`
        (ou `bun` no PATH) — o mesmo invólucro que ~/.bend/bin/bend
        usa localmente.
   As fontes em `scripts/provas-bend/` são cópia byte a byte de `core/`
   da tag v1.5.3 (PROOF.bend, LAWS.bend, módulos, laws/, proofs/):
   o porte consome só os artefatos gerados, mas a prova é sobre as
   fontes que os geraram — sem vendored, o passo 3 não teria o que
   rodar. `[provasDir] [generatedDir]` por argumento são a superfície
   do teste deste script. */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PROVAS = process.argv[2] ? path.resolve(process.argv[2]) : path.join(RAIZ, 'scripts', 'provas-bend');
const GENERATED = process.argv[3] ? path.resolve(process.argv[3]) : path.join(RAIZ, 'casca-real', 'src', 'generated');
const PROOF_BEND = path.join(PROVAS, 'PROOF.bend');

/* As três regras de `core/unsafe-scan.mjs` da 1.5.3, sem cópia do módulo:
   o porte só precisa da varredura sobre as suas fontes vendored. */
/** @type {ReadonlyArray<{regra: string, padrao: RegExp}>} */
const REGRAS_UNSAFE = [
  {regra: '@unsafe', padrao: /@unsafe\b/},
  {regra: 'def estrangeira', padrao: /\bdef\s+[A-Za-z_][\w.]*\?\s*\(/},
  {regra: 'import por string', padrao: /\bimport\s+"/},
];

/** Arquivos `.bend` sob `raiz`, relativos POSIX, em ordem estável. @param {string} raiz @returns {string[]} */
function arquivosBendSob(raiz) {
  const encontrados = [];
  const pilha = [raiz];
  while (pilha.length) {
    const dir = /** @type {string} */ (pilha.pop());
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true})) {
      const abs = path.join(dir, entrada.name);
      if (entrada.isDirectory()) pilha.push(abs);
      else if (entrada.isFile() && entrada.name.endsWith('.bend')) encontrados.push(path.relative(raiz, abs).split(path.sep).join('/'));
    }
  }
  return encontrados.sort();
}

/** @param {string} raiz @returns {string[]} linhas de achado, uma por escape */
function varreduraUnsafe(raiz) {
  const achados = [];
  for (const relativo of arquivosBendSob(raiz)) {
    const linhas = fs.readFileSync(path.join(raiz, ...relativo.split('/')), 'utf8').split('\n');
    linhas.forEach((texto, indice) => {
      for (const {regra, padrao} of REGRAS_UNSAFE) {
        if (padrao.test(texto)) achados.push(`  provas-bend/${relativo}:${indice + 1} [${regra}] ${texto.trim()}`);
      }
    });
  }
  return achados;
}

/** @param {string} msg */
function reprovar(msg) {
  console.error(msg);
  process.exit(1);
}

if (!fs.existsSync(PROOF_BEND)) {
  reprovar(`test:proof: PROOF.bend não achado em ${PROOF_BEND}; esperado a cópia de core/PROOF.bend da 1.5.3 em scripts/provas-bend/.`);
}

const achados = varreduraUnsafe(PROVAS);
if (achados.length) {
  reprovar([`escape do verificador nas fontes vendored (${achados.length}); um bend 2.0.27 aceitaria prova falsa por aqui (#47):`, ...achados].join('\n'));
}

const modulosVendored = new Set(
  arquivosBendSob(PROVAS)
    .filter((relativo) => !relativo.includes('/') && relativo !== 'PROOF.bend' && relativo !== 'LAWS.bend')
    .map((relativo) => relativo.slice(0, -'.bend'.length)),
);
const artefatos = fs.existsSync(GENERATED)
  ? fs.readdirSync(GENERATED).filter((nome) => nome.endsWith('.core.js')).map((nome) => nome.slice(0, -'.core.js'.length)).sort()
  : [];
const semFonte = artefatos.filter((modulo) => !modulosVendored.has(modulo));
if (semFonte.length) {
  reprovar(`test:proof: artefato(s) carregado(s) sem fonte Bend vendored: ${semFonte.join(', ')} (esperado <módulo>.bend em scripts/provas-bend/ por artefato; re-vendore de core/ da tag nova).`);
}

const bendBin = process.env.BEND_BIN || 'bend';
const ehFonteTs = bendBin.endsWith('.ts');
/* A entrada vai com barras normais por uniformidade do log; a causa
   real da falha no Windows é outra: o bend fatia o `realpathSync` por
   '/' (bend2/bend.ts, book_load) e no Windows o realpath volta com
   '\', então o diretório sai vazio e `./LAWS.bend` vira relativo ao
   cwd. O CI não tolera mais essa falha: o workflow aplica
   `scripts/provas-bend/bend-windows-path.patch` ao bend pinado (API
   node:path) e exige REQUIRE_BEND=1 nos três SOs — a tolerância
   abaixo fica só para uso local/manual (run 48849292315). */
const entradaBend = PROOF_BEND.split(path.sep).join('/');
const r = spawnSync(ehFonteTs ? process.env.BUN_BIN || 'bun' : bendBin, ehFonteTs ? [bendBin, entradaBend] : [entradaBend], {
  // BEND_NO_TELEMETRY=1 desliga a checagem diária do CLI do bend — o portão não fala com a rede (como em core/proof.mjs).
  env: {...process.env, BEND_NO_TELEMETRY: '1'},
  encoding: 'utf8',
});
if (r.error?.code === 'ENOENT') {
  if (process.env.REQUIRE_BEND === '1') {
    reprovar(`test:proof: REQUIRE_BEND=1 mas o bend não foi achado (binário: ${ehFonteTs ? process.env.BUN_BIN || 'bun' : bendBin}); esperado a toolchain pinada da 1.5.3 (core/toolchain.json: bend 2.0.39 de bendlang/bend@9e8d7b79 via bun 1.4.2; no CI o workflow instala os dois e aponta BEND_BIN para o bend2/main.ts).`);
  }
  console.log('bend não encontrado; provas ignoradas (instale: https://bend-lang.com)');
  process.exit(0);
}
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
if (r.status !== 0) {
  /* Uso local/manual apenas (PROVAS_TOLERAR_FALHA=1 à mão): o bend
     2.0.39 sem patch extrai o diretório do arquivo por
     `realpath.slice(... '/')` (bend2/bend.ts, book_load); no Windows o
     realpath volta com '\', o diretório sai vazio e todo import vira
     relativo ao cwd — `no such file: .../tauri/LAWS.bend` (run
     48849292315). Não é lei caída: é o bend que não resolve imports
     no Windows sem o patch. O workflow de CI não define esta
     variável: aplica o patch e prova com REQUIRE_BEND=1 nos três SOs. */
  if (process.env.PROVAS_TOLERAR_FALHA === '1') {
    console.error('test:proof: PROVAS FALHARAM sob PROVAS_TOLERAR_FALHA=1 — tolerado só com a variável (uso local/manual; o workflow de CI não a define mais: aplica o patch bend-windows-path e exige REQUIRE_BEND=1 nos três SOs).');
    process.exit(0);
  }
  console.error('PROOF.bend falhou: alguma lei caiu.');
  process.exit(r.status ?? 1);
}
console.log(`test:proof: ok — provas verdes (${modulosVendored.size} módulos vendored, ${artefatos.length} artefatos conferidos).`);
