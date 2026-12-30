// @ts-check
/* Fidelidade da cópia fiel do renderer: sha256 de cada arquivo de
   `casca-real/src/` contra o manifesto fixado ao lado (`manifesto-
   fidelidade-renderer.json`, gerado de `desk/src` da tag v1.5.3).
   É a perna "rebuild não muda byte" do `verify:bend` fiel
   (core/verify.mjs: hasheia os artefatos, regenera e falha se mudar
   qualquer byte) adaptada ao que o porte faz: ele não recompila Bend,
   consome a cópia já feita — então o byte esperado é o da árvore fiel,
   não o de um rebuild local. Roda sem a cópia de referência presente
   (o manifesto a substitui).
   Nesta branch vale o redesenho: os arquivos de `liberados-redesenho.json`,
   agrupados pela fatia que mexeu neles, podem mudar, nascer ou sair. Todo o
   resto continua igual à 1.5.3. Liberado que não mudou reprova, para a lista
   não guardar sobra que esconda mudança sem querer.
   Com `[alvo] [manifesto] [liberados]` por argumento, confere outra árvore —
   superfície do teste deste script. */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const alvoArg = process.argv[2];
const manifestoArg = process.argv[3];
const liberadosArg = process.argv[4];
const ALVO = alvoArg ? path.resolve(alvoArg) : path.join(RAIZ, 'casca-real', 'src');
const MANIFESTO = manifestoArg ? path.resolve(manifestoArg) : path.join(RAIZ, 'scripts', 'manifesto-fidelidade-renderer.json');
const LIBERADOS = liberadosArg ? path.resolve(liberadosArg) : alvoArg ? null : path.join(RAIZ, 'scripts', 'liberados-redesenho.json');

/** @param {string} caminho @returns {{sha256: string, bytes: number}} */
function impressaoDe(caminho) {
  const dados = fs.readFileSync(caminho);
  return {sha256: createHash('sha256').update(dados).digest('hex'), bytes: dados.length};
}

/** Lista os arquivos sob `raiz`, relativos POSIX, em ordem estável. @param {string} raiz @returns {string[]} */
function arquivosSob(raiz) {
  const encontrados = [];
  const pilha = [raiz];
  while (pilha.length) {
    const dir = /** @type {string} */ (pilha.pop());
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entrada.name);
      if (entrada.isDirectory()) pilha.push(abs);
      else if (entrada.isFile() || entrada.isSymbolicLink()) encontrados.push(path.relative(raiz, abs).split(path.sep).join('/'));
    }
  }
  return encontrados.sort();
}

/** @param {{erro: string, recebeu: string, esperado: string}} falha */
function reprovar(falha) {
  console.error(`verify:fidelidade: ${falha.erro}\n  recebido: ${falha.recebeu}\n  esperado: ${falha.esperado}`);
  process.exit(1);
}

if (!fs.existsSync(MANIFESTO)) {
  reprovar({erro: 'manifesto não achado', recebeu: MANIFESTO, esperado: 'scripts/manifesto-fidelidade-renderer.json gerado de desk/src v1.5.3'});
}
if (!fs.existsSync(ALVO)) {
  reprovar({erro: 'árvore do renderer não achada', recebeu: ALVO, esperado: 'casca-real/src (cópia fiel da 1.5.3)'});
}

const manifesto = JSON.parse(fs.readFileSync(MANIFESTO, 'utf8'));
const esperado = manifesto.arquivos || {};
const atuais = arquivosSob(ALVO);
const conjuntoAtual = new Set(atuais);
const divergencias = [];
/** @type {Map<string, string>} caminho liberado → fatia que o liberou */
const liberados = new Map();
if (LIBERADOS) {
  /** @type {Record<string, unknown>} */
  const fatias = JSON.parse(fs.readFileSync(LIBERADOS, 'utf8')).fatias ?? {};
  for (const [fatia, caminhos] of Object.entries(fatias)) {
    if (!Array.isArray(caminhos) || caminhos.some((caminho) => typeof caminho !== 'string')) {
      reprovar({erro: `liberados da fatia "${fatia}" inválidos em ${LIBERADOS}`, recebeu: JSON.stringify(caminhos), esperado: 'lista de caminhos relativos a casca-real/src'});
    }
    for (const caminho of /** @type {string[]} */ (caminhos)) if (!liberados.has(caminho)) liberados.set(caminho, fatia);
  }
}
/** Liberados que de fato saíram da 1.5.3. @type {Set<string>} */
const mudados = new Set();

for (const [relativo, impressao] of Object.entries(esperado)) {
  if (!conjuntoAtual.has(relativo)) {
    if (liberados.has(relativo)) {
      mudados.add(relativo);
      continue;
    }
    divergencias.push(`${relativo}: sumiu (esperado sha256 ${impressao.sha256.slice(0, 12)} de ${impressao.bytes} bytes)`);
    continue;
  }
  const atual = impressaoDe(path.join(ALVO, ...relativo.split('/')));
  if (atual.sha256 !== impressao.sha256) {
    if (liberados.has(relativo)) {
      mudados.add(relativo);
      continue;
    }
    divergencias.push(`${relativo}: sha256 ${atual.sha256.slice(0, 12)} (${atual.bytes} bytes) != esperado ${impressao.sha256.slice(0, 12)} (${impressao.bytes} bytes)`);
  }
}
for (const relativo of atuais) {
  if (Object.prototype.hasOwnProperty.call(esperado, relativo)) continue;
  if (liberados.has(relativo)) mudados.add(relativo);
  else divergencias.push(`${relativo}: arquivo extra, fora do manifesto da cópia fiel`);
}
for (const [relativo, fatia] of liberados) {
  if (!mudados.has(relativo)) divergencias.push(`${relativo}: liberado sem mudança (fatia "${fatia}"); tire da lista`);
}

if (divergencias.length) {
  for (const linha of divergencias.sort()) console.error(`  ${linha}`);
  reprovar({
    erro: `${divergencias.length} divergência(s) da cópia fiel 1.5.3 em ${path.relative(RAIZ, ALVO) || ALVO}`,
    recebeu: 'bytes diferentes dos fixados no manifesto',
    esperado: 'árvore idêntica a desk/src v1.5.3, menos os liberados; mudança de propósito entra em scripts/liberados-redesenho.json, na fatia que a fez',
  });
}
const iguais = Object.keys(esperado).filter((relativo) => !mudados.has(relativo)).length;
console.log(`verify:fidelidade: ok — ${iguais} arquivos conferem com desk/src v1.5.3; ${mudados.size} liberados pelo redesenho.`);
