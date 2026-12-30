// @ts-check
/* Retrato dos dados reais (guardas-ci, parte b): fotografa por
   `lstat` (caminho, tamanho, mtime — nunca abre arquivo) as pastas
   de dados reais do usuário (Application Support/Summa e Mesa de
   Estudos, %APPDATA% no Windows, ~/.config no Linux e a pasta
   `runtimePath` do config.json real) antes dos testes e confere
   depois; qualquer mudança reprova. Lista vazia reprova também —
   MD5 de lista vazia já foi aceito como prova uma vez. No CI não
   há dados reais: `semear` cria sentinelas sintéticas nessas
   pastas do runner (só com CI=true e só se a pasta não existir);
   fora do CI este script nunca escreve nelas. A saída é só
   contagem e hash — nome de arquivo real nunca é impresso. O
   arquivo do retrato mora na pasta temporária do sistema (no CI,
   $RUNNER_TEMP via tmpdir) e guarda os caminhos para comparar;
   ele não é impresso nem versionado. */

import {createHash} from 'node:crypto';
import {existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {caminhosDeDadosReais} from './isolamento-captura.mjs';

/** Erro nomeado do retrato (stderr do chamador, saída diferente de zero). */
export class ErroRetratoDadosReais extends Error {
  /** @param {string} codigo @param {string} detalhe */
  constructor(codigo, detalhe) {
    super(`${codigo}: ${detalhe}`);
    this.codigo = codigo;
  }
}

/**
 * @typedef {{caminho: string, tipo: string, tamanho: number, mtimeMs: number}} EntradaRetrato
 * @typedef {{versao: number, entradas: EntradaRetrato[], total: number, conteudo: number, hash: string}} Retrato
 * @typedef {{casaReal?: string, plataforma?: string, appdata?: string,
 *            xdgConfig?: string}} OpcoesCaminhosReais
 */

/**
 * O hash do retrato: sha256 das linhas `caminho<TAB>tipo<TAB>tamanho
 * <TAB>mtimeMs` ordenadas por caminho.
 * @param {EntradaRetrato[]} entradas @returns {string}
 */
export function hashDoRetrato(entradas) {
  const linhas = [...entradas]
    .sort((a, b) => (a.caminho < b.caminho ? -1 : a.caminho > b.caminho ? 1 : 0))
    .map((e) => `${e.caminho}\t${e.tipo}\t${e.tamanho}\t${Math.trunc(e.mtimeMs)}`);
  return createHash('sha256').update(linhas.join('\n'), 'utf8').digest('hex');
}

/**
 * Coleta as entradas das pastas por `lstat` (symlink não é seguido
 * nem aberto: conta o link, não o alvo). Pasta ausente contribui
 * zero entradas.
 * @param {string[]} diretorios
 * @returns {{entradas: EntradaRetrato[], total: number, conteudo: number, hash: string}}
 */
function coletarEntradas(diretorios) {
  /** @type {EntradaRetrato[]} */
  const entradas = [];
  /** @param {string} caminho */
  const visitar = (caminho) => {
    /** @type {import('node:fs').Stats} */
    let stats;
    try { stats = lstatSync(caminho); } catch { return; }
    const tipo = stats.isSymbolicLink() ? 'link'
      : stats.isDirectory() ? 'dir'
      : stats.isFile() ? 'arquivo' : 'outro';
    entradas.push({caminho, tipo, tamanho: stats.size, mtimeMs: stats.mtimeMs});
    if (tipo !== 'dir') return;
    /** @type {string[]} */
    let nomes = [];
    try { nomes = readdirSync(caminho).sort(); } catch { return; }
    for (const nome of nomes) visitar(path.join(caminho, nome));
  };
  for (const diretorio of diretorios) visitar(path.resolve(diretorio));
  const raizes = new Set(diretorios.map((d) => path.resolve(d)));
  const conteudo = entradas.filter((e) => !raizes.has(e.caminho)).length;
  return {entradas, total: entradas.length, conteudo, hash: hashDoRetrato(entradas)};
}

/**
 * Tira o retrato das pastas. Retrato vazio (nada além das próprias pastas)
 * lança `ERRO_RETRATO_VAZIO`: sem nada fotografado, nada foi provado.
 * @param {string[]} diretorios @returns {Retrato}
 */
export function tirarRetrato(diretorios) {
  const coletado = coletarEntradas(diretorios);
  if (coletado.conteudo === 0) {
    throw new ErroRetratoDadosReais('ERRO_RETRATO_VAZIO',
      `retrato vazio: nenhuma entrada além das ${diretorios.length} pasta(s) fotografada(s); esperado ao menos 1 arquivo/link fotografado (lista vazia não prova nada)`);
  }
  return {versao: 1, entradas: coletado.entradas, total: coletado.total, conteudo: coletado.conteudo, hash: coletado.hash};
}

/**
 * Confere o estado atual contra o retrato tirado antes. Devolve a
 * contagem de diferenças (nunca os nomes): entradas criadas,
 * apagadas ou com tamanho/mtime mudados contam como diferença.
 * @param {Retrato} retrato @param {string[]} diretorios
 * @returns {{iguais: boolean, antes: number, depois: number,
 *            diferencas: number, hashAntes: string, hashDepois: string}}
 */
export function conferirRetrato(retrato, diretorios) {
  if (!retrato || !Array.isArray(retrato.entradas)
    || (retrato.conteudo ?? retrato.entradas.length) === 0) {
    throw new ErroRetratoDadosReais('ERRO_RETRATO_VAZIO',
      'retrato conferido está vazio (sem arquivo/link fotografado); esperado retrato tirado antes dos testes com conteúdo');
  }
  const atual = coletarEntradas(diretorios);
  /** @param {EntradaRetrato[]} entradas */
  const porCaminho = (entradas) => new Map(entradas.map((e) => [e.caminho,
    `${e.tipo}\t${e.tamanho}\t${Math.trunc(e.mtimeMs)}`]));
  const antes = porCaminho(retrato.entradas);
  const depois = porCaminho(atual.entradas);
  let diferencas = 0;
  for (const [caminho, assinatura] of antes) {
    if (depois.get(caminho) !== assinatura) diferencas++;
  }
  for (const caminho of depois.keys()) {
    if (!antes.has(caminho)) diferencas++;
  }
  return {
    iguais: diferencas === 0,
    antes: retrato.entradas.length,
    depois: atual.total,
    diferencas,
    hashAntes: hashDoRetrato(retrato.entradas),
    hashDepois: atual.hash,
  };
}

/**
 * As pastas de dados reais fotografadas pelo CLI: as fixas por
 * plataforma mais a pasta `runtimePath` do config.json real
 * (presente, a pasta tem de existir — senão o erro é claro e nada
 * é fotografado pela metade).
 * @param {OpcoesCaminhosReais} [opcoes] @returns {string[]}
 */
export function diretoriosDoRetrato(opcoes = {}) {
  return caminhosDeDadosReais({...opcoes, incluirRuntimeDoConfig: true});
}

/** Nome e conteúdo da sentinela sintética semeada no CI. */
const NOME_SENTINELA = 'sentinela-guardas-ci.txt';
const CONTEUDO_SENTINELA = 'sentinela sintética das guardas-ci (CI): nenhum teste pode tocar esta pasta\n';

/**
 * Semeia arquivos sentinela sintéticos nas pastas de dados reais do
 * runner — SOMENTE com CI=true e SOMENTE onde a pasta ainda não
 * existe (fora do CI, ou com a pasta existente, nada é escrito).
 * Ao criar "Mesa de Estudos", escreve um config.json sintético
 * apontando `runtimePath` para uma pasta sintética temporária
 * também semeada, para o retrato exercitar esse caminho no CI.
 * @param {OpcoesCaminhosReais & {ci?: boolean,
 *          diretorioRuntimeSintetico?: string}} [opcoes]
 * @returns {{semeados: number, existentes: number, runtimeSemeado: boolean}}
 */
export function semearSentinelasSinteticas(opcoes = {}) {
  const ci = opcoes.ci ?? (process.env.CI === 'true');
  if (!ci) {
    throw new ErroRetratoDadosReais('ERRO_USO',
      'ci=false; esperado CI=true para semear sentinelas (fora do CI nunca se escreve nas pastas de dados reais)');
  }
  const fixos = caminhosDeDadosReais(opcoes);
  let semeados = 0;
  let existentes = 0;
  let mesaCriada = false;
  for (const diretorio of fixos) {
    if (existsSync(diretorio)) { existentes++; continue; }
    mkdirSync(diretorio, {recursive: true});
    writeFileSync(path.join(diretorio, NOME_SENTINELA), CONTEUDO_SENTINELA);
    semeados++;
    if (path.basename(diretorio) === 'Mesa de Estudos') mesaCriada = true;
  }
  let runtimeSemeado = false;
  if (mesaCriada) {
    const runtimeSintetico = opcoes.diretorioRuntimeSintetico
      ?? path.join(tmpdir(), 'summa-guardas-ci-runtime-real');
    if (!existsSync(runtimeSintetico)) {
      mkdirSync(path.join(runtimeSintetico, 'livros'), {recursive: true});
      writeFileSync(path.join(runtimeSintetico, 'desk.json'), '{"sentinela":"guardas-ci"}\n');
      writeFileSync(path.join(runtimeSintetico, 'livros', NOME_SENTINELA), CONTEUDO_SENTINELA);
      runtimeSemeado = true;
    }
    const pastaMesa = fixos.find((d) => path.basename(d) === 'Mesa de Estudos');
    if (pastaMesa) {
      writeFileSync(path.join(pastaMesa, 'config.json'),
        `${JSON.stringify({runtimePath: runtimeSintetico, courses: []}, null, 2)}\n`);
    }
  }
  return {semeados, existentes, runtimeSemeado};
}

/** Arquivo padrão do retrato, na pasta temporária do sistema. */
export const CAMINHO_PADRAO_RETRATO = path.join(tmpdir(), 'summa-nativo-retrato-antes.json');

/**
 * CLI: `tirar [arquivo]` / `conferir [arquivo]` / `semear`. A saída
 * é só contagem e hash (ou o resumo da semeadura); em divergência,
 * o erro traz contagens e hashes, nunca nomes de arquivos reais.
 * @param {string[]} argv @returns {number}
 */
export function executarCliRetrato(argv) {
  const modo = argv[0];
  try {
    if (modo === 'tirar') {
      const arquivo = argv[1] ?? CAMINHO_PADRAO_RETRATO;
      const retrato = tirarRetrato(diretoriosDoRetrato());
      writeFileSync(arquivo, `${JSON.stringify(retrato, null, 2)}\n`);
      console.log(JSON.stringify({ok: true, modo, entradas: retrato.total, hash: retrato.hash}));
      return 0;
    }
    if (modo === 'conferir') {
      const arquivo = argv[1] ?? CAMINHO_PADRAO_RETRATO;
      /** @type {Retrato} */
      const retrato = JSON.parse(readFileSync(arquivo, 'utf8'));
      const resultado = conferirRetrato(retrato, diretoriosDoRetrato());
      if (!resultado.iguais) {
        console.error(`ERRO_RETRATO_MUDOU: entradas antes=${resultado.antes} depois=${resultado.depois} diferencas=${resultado.diferencas} hashAntes=${resultado.hashAntes} hashDepois=${resultado.hashDepois}`);
        return 1;
      }
      console.log(JSON.stringify({ok: true, modo, entradas: resultado.depois, hash: resultado.hashDepois}));
      return 0;
    }
    if (modo === 'semear') {
      const resumo = semearSentinelasSinteticas();
      console.log(JSON.stringify({ok: true, modo, ...resumo}));
      return 0;
    }
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : String(erro));
    return 1;
  }
  console.error('uso: retrato-dados-reais.mjs <tirar|conferir|semear> [arquivo-do-retrato]');
  return 2;
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  process.exitCode = executarCliRetrato(process.argv.slice(2));
}
