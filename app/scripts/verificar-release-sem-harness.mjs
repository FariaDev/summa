// @ts-check
/* Scanner tripwire da §6 do blueprint S1-E/F: procura bytes UTF-8 de
   costuras de prova no executável release e nos arquivos plaintext do
   `dist` (cada conteúdo e cada caminho relativo), sem depender de
   fronteira, extensão, `strings`, `nm` ou decodificação Brotli. Envs são
   autoridade do Rust e por isso só reprovam no executável; símbolos e
   modos longos reprovam no executável e no frontend. Nenhum erro imprime
   caminho absoluto/pessoal: a origem é `binario` ou o relativo do dist. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export class ErroVerificarReleaseSemHarness extends Error {
  /** @param {string} mensagem */
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroVerificarReleaseSemHarness';
  }
}

export const ENVS_NATIVO_PROIBIDAS = Object.freeze([
  'SUMMA_NATIVO_CASCA_ESCOLHA',
  'SUMMA_NATIVO_CASCA_CONFIRMAR',
  'SUMMA_NATIVO_CASCA_SEM_ABRIR',
  'SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR',
  'SUMMA_NATIVO_CASCA_LOG_SEM_ABRIR',
  'SUMMA_NATIVO_SEM_REDE',
  'SUMMA_NATIVO_TUTOR_FAKE',
  'SUMMA_NATIVO_FAKE_OPENCODE',
  'SUMMA_NATIVO_ZEN_PROVA',
  'SUMMA_NATIVO_ARXIV_BASE',
  'SUMMA_NATIVO_GGB_PACK',
  'SUMMA_NATIVO_GGB_COMANDO',
  'SUMMA_NATIVO_CASCA_ZEN_FAKE_URL',
  'SUMMA_NATIVO_LADO_PROVA',
  'SUMMA_NATIVO_STORAGE_PROVA',
  'SUMMA_NATIVO_RELOGIO_PROVA',
  'SUMMA_NATIVO_AUTOTESTE_CADERNO',
  'SUMMA_NATIVO_DEBUG',
  'SUMMA_NATIVO_ROLAR',
  'SUMMA_NATIVO_CASCA_ROLAR',
  'SUMMA_NATIVO_CASCA_PDF',
  'SUMMA_NATIVO_TEMA',
  'SUMMA_NATIVO_CAPTURA_ABA',
  'SUMMA_NATIVO_IR_IMPRESSA',
  'SUMMA_NATIVO_BUSCAR',
  'SUMMA_NATIVO_ATUALIZADOR',
  'SUMMA_NATIVO_ATUALIZAR_INSTALAR',
  'SUMMA_NATIVO_CASCA_VIRGEM',
  'SUMMA_NATIVO_CASCA_LIVRE',
  'SUMMA_NATIVO_CAPTURA_FIXTURE',
  'SUMMA_NATIVO_CONFERIR_TRACE',
  'SUMMA_NATIVO_NOTIFICAR_FORCAR',
  'SUMMA_NATIVO_NOTIFICAR_PROVA',
  'SUMMA_NATIVO_PHONE_HOST',
  'SUMMA_NATIVO_MEDIR_ROTEIRO',
  'SUMMA_NATIVO_MEDIR_SAIDA',
]);

export const ENVS_TESTE_PROIBIDAS = Object.freeze([
  'SUMMA_TESTE_FILHO_CADERNOS',
  'SUMMA_TESTE_AUTH_PERFIL',
  'SUMMA_TESTE_AUTH_SEM_HOME',
  'SUMMA_TESTE_COFRE_REAL',
  'SUMMA_TESTE_FILHO_IDIOMA',
  'SUMMA_TESTE_ORFAOS_DONO',
  'SUMMA_TESTE_ORFAOS_FAKE',
  'SUMMA_TESTE_SINAIS_DIR',
  'SUMMA_TESTE_SINAIS_FAKE',
  'SUMMA_TESTE_SONDA_CONSOLE',
  'SUMMA_TESTE_CADERNO_R3_RAIZ',
  'SUMMA_TESTE_FILHO_CADERNO_R3',
]);

export const SIMBOLOS_PROIBIDOS = Object.freeze([
  'casca_lado_prova',
  'casca_relogio_prova',
  'casca_storage_prova',
  'relogio-prova',
  '__SUMMA_NATIVO_RELOGIO_PROVA_MS__',
  'phonepop',
  'phonepare',
  'phonesonda',
]);

export const MODOS_PROIBIDOS = Object.freeze([
  'xournale2e',
  'modelosrolagem',
  'openimagepar',
  'attachparimg',
  'backuppar',
  'pdfescala',
  'ladoestrutura',
  'mesaestrutura',
  'mesacorrecao',
  'acessmac',
  'exportpend',
  'notaguard',
  'quadropend',
  'minipend',
  'pecainspect',
]);

const TOKENS_BINARIO = Object.freeze([...ENVS_NATIVO_PROIBIDAS, ...ENVS_TESTE_PROIBIDAS, ...SIMBOLOS_PROIBIDOS, ...MODOS_PROIBIDOS]);
const TOKENS_FRONTEND = Object.freeze([...SIMBOLOS_PROIBIDOS, ...MODOS_PROIBIDOS]);
const BASE_CASCA = Buffer.from('SUMMA_NATIVO_CASCA', 'utf8');
const CASCA_DIR_PERMITIDA = Buffer.from('SUMMA_NATIVO_CASCA_DIR', 'utf8');

/** Conta ocorrências sobrepostas, sem fronteira. @param {Buffer} bytes @param {Buffer} token @returns {number} */
export function contarOcorrencias(bytes, token) {
  let total = 0;
  for (let at = 0, i; (i = bytes.indexOf(token, at)) !== -1; at = i + 1) total += 1;
  return total;
}

/** @param {string} token @returns {Buffer} */
function bytesDe(token) {
  return Buffer.from(token, 'utf8');
}

/** @param {string} rotulo @param {string} esperado @returns {never} */
function erroDeLeitura(rotulo, esperado) {
  throw new ErroVerificarReleaseSemHarness(`${rotulo} ilegível; recebido: arquivo/pasta ausente ou sem permissão; esperado ${esperado}`);
}

/** @param {string} caminho @param {string} rotulo @returns {Buffer} */
function lerBytesObrigatorios(caminho, rotulo) {
  try {
    return fs.readFileSync(caminho);
  } catch {
    return erroDeLeitura(rotulo, 'um arquivo legível passado explicitamente por argumento');
  }
}

/** Coleta todos os arquivos do dist em ordem estável, com relativos `/`. @param {string} dist @returns {string[]} */
function coletarArquivosDist(dist) {
  let estatistica;
  try {
    estatistica = fs.statSync(dist);
  } catch {
    return erroDeLeitura('dist', 'uma pasta legível passada explicitamente por --dist');
  }
  if (!estatistica.isDirectory()) {
    throw new ErroVerificarReleaseSemHarness('dist inválido; recebido: caminho que não é pasta; esperado a pasta dist gerada pelo build');
  }
  /** @type {string[]} */
  const arquivos = [];
  const pilha = [''];
  while (pilha.length > 0) {
    const relativo = /** @type {string} */ (pilha.pop());
    const absoluto = path.join(dist, relativo);
    /** @type {fs.Dirent[]} */
    let entradas;
    try {
      entradas = fs.readdirSync(absoluto, {withFileTypes: true});
    } catch {
      return erroDeLeitura(`dist/${relativo || '.'}`, 'todas as pastas do dist legíveis');
    }
    entradas.sort((a, b) => a.name.localeCompare(b.name));
    for (const entrada of entradas) {
      const rel = relativo ? `${relativo}/${entrada.name}` : entrada.name;
      if (entrada.isDirectory()) pilha.push(rel);
      else if (!entrada.isSymbolicLink() || fs.statSync(path.join(dist, rel)).isFile()) arquivos.push(rel);
    }
  }
  return arquivos.sort();
}

/**
 * Adiciona uma falha uma única vez por origem/token.
 * @param {string[]} falhas @param {Set<string>} vistos @param {string} origem @param {string} token
 */
function registrarFalha(falhas, vistos, origem, token) {
  const chave = `${origem}\0${token}`;
  if (vistos.has(chave)) return;
  vistos.add(chave);
  falhas.push(`  - ${origem}: ${token}`);
}

/**
 * Executa o scan e lança erro nomeado com a lista completa das falhas.
 * @param {{binario: string, dist: string}} entradas
 * @returns {{arquivosDist: number}}
 */
export function verificarReleaseSemHarness(entradas) {
  if (!entradas?.binario || !entradas?.dist) {
    throw new ErroVerificarReleaseSemHarness(`argumentos incompletos; recebido binario=${entradas?.binario ? 'presente' : 'ausente'}, dist=${entradas?.dist ? 'presente' : 'ausente'}; esperado --binario <executavel> --dist <pasta-dist>`);
  }
  const bytesBinario = lerBytesObrigatorios(entradas.binario, 'binario');
  /** @type {string[]} */
  const falhas = [];
  const vistos = new Set();
  for (const token of TOKENS_BINARIO) {
    if (bytesBinario.includes(bytesDe(token))) registrarFalha(falhas, vistos, 'binario', token);
  }
  if (contarOcorrencias(bytesBinario, BASE_CASCA) !== contarOcorrencias(bytesBinario, CASCA_DIR_PERMITIDA)) {
    registrarFalha(falhas, vistos, 'binario', 'SUMMA_NATIVO_CASCA fora de SUMMA_NATIVO_CASCA_DIR');
  }

  const arquivos = coletarArquivosDist(entradas.dist);
  for (const relativo of arquivos) {
    let bytes;
    try {
      bytes = fs.readFileSync(path.join(entradas.dist, relativo));
    } catch {
      return erroDeLeitura(`dist/${relativo}`, 'todo arquivo do dist legível em bytes');
    }
    const bytesCaminho = bytesDe(relativo);
    for (const token of TOKENS_FRONTEND) {
      const procurado = bytesDe(token);
      if (bytes.includes(procurado) || bytesCaminho.includes(procurado)) {
        registrarFalha(falhas, vistos, `dist/${relativo}`, token);
      }
    }
  }
  if (falhas.length > 0) {
    throw new ErroVerificarReleaseSemHarness(`release contém harness proibido:\n${falhas.join('\n')}`);
  }
  return {arquivosDist: arquivos.length};
}

/**
 * @param {string[]} argv
 * @returns {{binario: string, dist: string}}
 */
export function analisarArgumentosScanner(argv) {
  /** @type {{binario?: string, dist?: string}} */
  const lidos = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg !== '--binario' && arg !== '--dist') {
      throw new ErroVerificarReleaseSemHarness(`argumento inválido ${JSON.stringify(arg)}; esperado somente --binario <executavel> --dist <pasta-dist>`);
    }
    const nome = arg.slice(2);
    const valor = argv[i + 1];
    if (!valor || valor.startsWith('--')) {
      throw new ErroVerificarReleaseSemHarness(`valor ausente para ${arg}; recebido ${JSON.stringify(valor ?? '')}; esperado ${arg} <caminho>`);
    }
    if (lidos[/** @type {'binario' | 'dist'} */ (nome)] !== undefined) {
      throw new ErroVerificarReleaseSemHarness(`argumento repetido ${arg}; esperado cada opção uma única vez`);
    }
    lidos[/** @type {'binario' | 'dist'} */ (nome)] = valor;
    i += 1;
  }
  if (!lidos.binario || !lidos.dist) {
    throw new ErroVerificarReleaseSemHarness(`argumentos incompletos; recebido binario=${lidos.binario ? 'presente' : 'ausente'}, dist=${lidos.dist ? 'presente' : 'ausente'}; esperado --binario <executavel> --dist <pasta-dist>`);
  }
  return {binario: lidos.binario, dist: lidos.dist};
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  try {
    const entradas = analisarArgumentosScanner(process.argv.slice(2));
    const resultado = verificarReleaseSemHarness(entradas);
    console.log(`release sem harness: binario limpo; dist limpo (${resultado.arquivosDist} arquivos)`);
  } catch (erro) {
    const nome = erro instanceof Error ? erro.name : 'ErroVerificarReleaseSemHarness';
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    console.error(`${nome}: ${mensagem}`);
    process.exitCode = 1;
  }
}
