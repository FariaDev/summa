// @ts-check
/* Fakes nomeados do cache GGB: o transporte Rust em memória com a semântica
   de arquivo da 1.5.3 (`<dir>/ggb/<id>.b64` normalizado como o `path.join`
   do SO, sem criar subpastas do id), o transporte em disco real e as
   mensagens de recusa do Rust. */
import fs from 'node:fs';
import path from 'node:path';

const pathJoin = path.join;
const mkdirRecursivo = (/** @type {string} */ dir) => fs.mkdirSync(dir, {recursive: true});
const writeFile = (/** @type {string} */ arquivo, /** @type {string} */ valor) => fs.writeFileSync(arquivo, valor);
const readFile = (/** @type {string} */ arquivo) => fs.readFileSync(arquivo, 'utf8');
const rmForcado = (/** @type {string} */ arquivo) => fs.rmSync(arquivo, {force: true});

/** Separadores do SO como no `path.join` da 1.5.3: no Windows `\` também
 * separa; no macOS/Linux é caractere comum do nome do arquivo. */
function ehWindowsFakeGgb() {
  return typeof process !== 'undefined' && process?.platform === 'win32';
}

/**
 * Segmentos normalizados de `${id}.b64` dentro de `ggb/` (mesma regra do
 * `ggb-cache.mjs` e do `ggb_cache.rs`); `null` para id vazio/NUL/escape.
 * @param {unknown} id
 * @returns {string[] | null}
 */
export function normalizarIdFakeGgb(id) {
  if (typeof id !== 'string' || !id || id.includes('\0')) return null;
  const windows = ehWindowsFakeGgb();
  const separadores = windows ? /[\\/]/ : /\//;
  /** @type {string[]} */
  const pilha = [];
  for (const segmento of `${id}.b64`.split(separadores)) {
    if (!segmento) continue;
    if (windows) {
      if (segmento === '.') continue;
      if (segmento === '..') {
        if (!pilha.length) return null;
        pilha.pop();
        continue;
      }
      const nome = segmento.replace(/[ .]+$/, '');
      if (!nome || nome === '.' || nome === '..') return null;
      pilha.push(nome);
      continue;
    }
    if (segmento === '.') continue;
    if (segmento === '..') {
      if (!pilha.length) return null;
      pilha.pop();
      continue;
    }
    pilha.push(segmento);
  }
  return pilha;
}

const MAX_GGB_CHARS_FAKE = 400000;

/** Fake nomeado dos comandos `casca_ggb_cache_ler/gravar/apagar` sobre disco
 * de verdade: recebe a pasta da casca e opera `<casca>/ggb` com a mesma regra
 * de caminho do `ggb_cache.rs` (`normalizarIdFakeGgb`), criando só a pasta
 * base `ggb/` (como o `mkdirSync(dir)` fiel, sem as subpastas do id). Serve
 * ao teste de paridade com a 1.5.3 porque o sistema operacional do runner
 * aplica as mesmas regras de nome (ADS `a:b`, dispositivo `con`, etc.). */
export class CacheGgbRustDiscoFake {
  /** @param {string} dir pasta da casca (`<dir>/ggb` é o cache) */
  constructor(dir) {
    this.dir = dir;
  }

  /** @param {string} comando @param {Record<string, any>} [args] @returns {Promise<unknown>} */
  async invoke(comando, args = {}) {
    if (comando === 'casca_ggb_cache_gravar') return this.gravar(args.id, args.valor);
    if (comando === 'casca_ggb_cache_ler') return this.ler(args.id);
    if (comando === 'casca_ggb_cache_apagar') return this.apagar(args.id);
    return undefined;
  }

  /** @param {unknown} id @param {string} comando @returns {string} */
  caminho(id, comando) {
    const segmentos = normalizarIdFakeGgb(id);
    if (!segmentos) {
      throw new Error(`${comando}: recebido id ${JSON.stringify(id)}; esperado id texto não vazio, sem NUL e sem ".." que saia de <casca>/ggb.`);
    }
    return pathJoin(this.dir, 'ggb', ...segmentos);
  }

  /** @param {string} id @param {string} valor @returns {null} */
  gravar(id, valor) {
    const caminho = this.caminho(id, 'casca_ggb_cache_gravar');
    try {
      mkdirRecursivo(pathJoin(this.dir, 'ggb'));
      writeFile(caminho, valor);
    } catch (erro) {
      throw new Error(`casca_ggb_cache_gravar: escrita de ${caminho} falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
    return null;
  }

  /** @param {string} id @returns {string} */
  ler(id) {
    const caminho = this.caminho(id, 'casca_ggb_cache_ler');
    let texto;
    try {
      texto = readFile(caminho);
    } catch {
      return '';
    }
    const aparado = texto.trim();
    const valido = aparado.length > 0
      && aparado.length <= MAX_GGB_CHARS_FAKE
      && /^[A-Za-z0-9+/=\r\n]+$/.test(aparado);
    return valido ? aparado : '';
  }

  /** @param {string} id @returns {null} */
  apagar(id) {
    const caminho = this.caminho(id, 'casca_ggb_cache_apagar');
    try {
      rmForcado(caminho);
    } catch (erro) {
      throw new Error(`casca_ggb_cache_apagar: remover ${caminho} falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
    return null;
  }
}

/** Fake nomeado dos comandos `casca_ggb_cache_ler/gravar/apagar`: arquivos
 * em memória, pasta base `ggb/` já existente e nenhuma subpasta criada (id com
 * `/` ou `\` no Windows falha ENOENT ao gravar e lê `''`, como a 1.5.3). */
export class CacheGgbRustFake {
  /** @param {Record<string, string>} [arquivosIniciais] conteúdo por id */
  constructor(arquivosIniciais = {}) {
    /** @type {Map<string, string>} */
    this.arquivos = new Map();
    for (const [id, valor] of Object.entries(arquivosIniciais)) {
      const segmentos = normalizarIdFakeGgb(id);
      if (segmentos) this.arquivos.set(segmentos.join('/'), valor);
    }
    /** @type {Array<[string, Record<string, any>]>} */
    this.chamadas = [];
    /** @type {string | null} erro fixo de gravação (ex.: 'disco cheio (fake)') */
    this.falhaGravar = null;
  }

  /** @param {string} comando @param {Record<string, any>} [args] @returns {Promise<unknown>} */
  async invoke(comando, args = {}) {
    this.chamadas.push([comando, args]);
    if (comando === 'casca_ggb_cache_gravar') return this.gravar(args.id, args.valor);
    if (comando === 'casca_ggb_cache_ler') return this.ler(args.id);
    if (comando === 'casca_ggb_cache_apagar') return this.apagar(args.id);
    return undefined;
  }

  /** @param {unknown} id @param {string} comando @returns {string} */
  segmentosOuErro(id, comando) {
    const segmentos = normalizarIdFakeGgb(id);
    if (!segmentos) {
      throw new Error(`${comando}: recebido id ${JSON.stringify(id)}; esperado id texto não vazio, sem NUL e sem ".." que saia de <casca>/ggb.`);
    }
    return segmentos.join('/');
  }

  /** @param {string} id @param {string} valor @returns {null} */
  gravar(id, valor) {
    if (this.falhaGravar) throw new Error(this.falhaGravar);
    const relativo = this.segmentosOuErro(id, 'casca_ggb_cache_gravar');
    if (relativo.split('/').length > 1) {
      throw new Error(`casca_ggb_cache_gravar: escrita de /sintetico/ggb/${relativo} falhou: ENOENT: no such file or directory (fake)`);
    }
    this.arquivos.set(relativo, valor);
    return null;
  }

  /** @param {string} id @returns {string} */
  ler(id) {
    const relativo = this.segmentosOuErro(id, 'casca_ggb_cache_ler');
    return this.arquivos.get(relativo) || '';
  }

  /** @param {string} id @returns {null} */
  apagar(id) {
    const relativo = this.segmentosOuErro(id, 'casca_ggb_cache_apagar');
    this.arquivos.delete(relativo);
    return null;
  }

  /** @returns {number} */
  contarGravacoes() {
    return this.chamadas.filter(([comando]) => comando === 'casca_ggb_cache_gravar').length;
  }
}
