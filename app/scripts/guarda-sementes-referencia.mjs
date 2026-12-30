// @ts-check
/* Teto da allowlist de sementes (Duet 17/12 02:25, condição a): a
   referência versionada (`scripts/guarda-sementes-referencia.txt`) lista
   chaves `caminho::simbolo` e só pode encolher. Entrada nova na allowlist
   fora da referência falha nomeando a chave; a referência que ganha linha
   em relação a `origin/main` falha quando o ref e o arquivo
   existem nele (no checkout raso do CI a comparação é pulada). Caminhos
   são normalizados (`\` -> `/`) e fins de linha `\r\n` viram `\n`. */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const ARQUIVO_REFERENCIA = 'scripts/guarda-sementes-referencia.txt';
export const REF_BASE = 'origin/main';

/** @param {string} caminho @returns {string} */
export function normalizarCaminho(caminho) {
  return caminho.replace(/\\/g, '/');
}

/** @param {string} caminho @param {string} simbolo @returns {string} */
export function chaveDe(caminho, simbolo) {
  return `${normalizarCaminho(caminho)}::${simbolo}`;
}

/** @param {string} texto @returns {{chaves: string[], erros: string[]}} */
export function lerReferenciaTexto(texto) {
  const linhas = texto.replace(/\r\n/g, '\n').split('\n');
  const chaves = [];
  const erros = [];
  const vistos = new Set();
  for (const [indice, bruta] of linhas.entries()) {
    const linha = bruta.trim();
    if (!linha || linha.startsWith('#')) continue;
    const partes = linha.split('::');
    if (partes.length !== 2 || !partes[0].trim() || !partes[1].trim()) {
      erros.push(`${ARQUIVO_REFERENCIA}:${indice + 1}: linha inválida "${linha}"; esperado formato caminho::simbolo (uma chave por linha).`);
      continue;
    }
    const chave = chaveDe(partes[0].trim(), partes[1].trim());
    if (vistos.has(chave)) {
      erros.push(`${ARQUIVO_REFERENCIA}:${indice + 1}: chave duplicada "${chave}"; esperado uma linha por chave no formato caminho::simbolo.`);
      continue;
    }
    vistos.add(chave);
    chaves.push(chave);
  }
  return {chaves, erros};
}

/** @param {string} raiz @returns {{chaves: Set<string>, erros: string[]}} */
export function lerReferencia(raiz) {
  const arquivo = path.join(raiz, ...ARQUIVO_REFERENCIA.split('/'));
  if (!fs.existsSync(arquivo)) {
    return {
      chaves: new Set(),
      erros: [`${ARQUIVO_REFERENCIA}: arquivo ausente; esperado lista de chaves no formato caminho::simbolo (uma por linha).`],
    };
  }
  const {chaves, erros} = lerReferenciaTexto(fs.readFileSync(arquivo, 'utf8'));
  return {chaves: new Set(chaves), erros};
}

/** @param {{caminho: string, simbolo: string}[]} entradas @param {Set<string>} chavesReferencia @returns {string[]} */
export function conferirTeto(entradas, chavesReferencia) {
  const erros = [];
  for (const [indice, entrada] of entradas.entries()) {
    const chave = chaveDe(entrada.caminho, entrada.simbolo);
    if (chavesReferencia.has(chave)) continue;
    erros.push(`allowlist entradas[${indice}]: chave "${chave}" fora da referência ${ARQUIVO_REFERENCIA}; `
      + 'esperado chave no formato caminho::simbolo já listada na referência. Entrada nova exige editar explicitamente '
      + `${ARQUIVO_REFERENCIA} (que só encolhe; não pode ganhar linha em relação a ${REF_BASE}); remova a entrada ou justifique a edição.`);
  }
  return erros;
}

/** @param {string} raiz @param {string[]} args @returns {import('node:child_process').SpawnSyncReturns<string> | null} */
function rodarGit(raiz, args) {
  const r = spawnSync('git', args, {cwd: raiz, encoding: 'utf8'});
  return r.error ? null : r;
}

/** @param {string} raiz @param {string[]} chavesAtuais @returns {string[]} */
export function conferirEncolhimento(raiz, chavesAtuais) {
  return conferirEncolhimentoDeLista(raiz, {
    arquivo: ARQUIVO_REFERENCIA,
    linhasAtuais: chavesAtuais,
    lerBase: (texto) => lerReferenciaTexto(texto).chaves,
    mensagem: (chave) => `${ARQUIVO_REFERENCIA}: referência ganhou linha "${chave}" em relação a ${REF_BASE}; `
      + 'esperado somente remover linhas da referência (formato caminho::simbolo). Edição para acrescentar chave exige mudança explícita em '
      + `${REF_BASE}; remova a linha nova.`,
  });
}

/** @param {string} raiz @param {{arquivo: string, linhasAtuais: string[], lerBase: (texto: string) => string[], mensagem: (linha: string) => string}} opcoes @returns {string[]} */
export function conferirEncolhimentoDeLista(raiz, {arquivo, linhasAtuais, lerBase, mensagem}) {
  const existe = rodarGit(raiz, ['rev-parse', '--verify', '--quiet', `${REF_BASE}^{commit}`]);
  if (!existe || existe.status !== 0) return [];
  const prefixo = rodarGit(raiz, ['rev-parse', '--show-prefix']);
  if (!prefixo || prefixo.status !== 0) return [];
  const rel = prefixo.stdout.trim().replace(/\/+$/, '');
  const noRepo = rel ? `${rel}/${arquivo}` : arquivo;
  const base = rodarGit(raiz, ['show', `${REF_BASE}:${noRepo}`]);
  if (!base || base.status !== 0) return [];
  const linhasBase = new Set(lerBase(base.stdout));
  return linhasAtuais.filter((linha) => !linhasBase.has(linha)).map(mensagem);
}
