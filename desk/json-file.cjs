// @ts-check
'use strict';

const crypto = require('node:crypto');
const fs = require('fs');
const path = require('path');

/* Leitura tolerante e escrita atômica de JSON (#43 fase 2): a mesma função
   estava copiada nos pacotes, no backup, no git-backup, no chat lateral e na
   promoção Livre. Quem precisa distinguir arquivo corrompido (activity-store) ou
   limitar tamanho (search-text) segue com a sua. */

/**
 * Lê e analisa um JSON; arquivo ausente ou ilegível vira null.
 * @param {string} file caminho absoluto
 * @returns {any|null}
 * @example readJson('/runtime/desk.json') // {...} ou null
 */
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Grava num temporário ao lado, descarrega no disco (fsync) e renomeia,
 * criando a pasta se faltar: quem lê nunca vê o arquivo pela metade, e a
 * queda de energia logo depois não perde o conteúdo novo (#664). Se o rename
 * falha de vez, o temporário sai e o arquivo antigo fica intacto.
 * @param {string} file caminho absoluto
 * @param {string|Buffer} data conteúdo já serializado
 * @param {{platform?: string, rename?: (from: string, to: string) => void, wait?: (ms: number) => void}} [deps]
 * @returns {void}
 * @example atomicWrite('/runtime/backup/config.json', `${JSON.stringify(config)}\n`)
 */
function atomicWrite(file, data, deps = {}) {
  /* Sufixo aleatório, não o relógio: duas gravações no mesmo milissegundo
     (a segunda durante a espera do retry da primeira) colidiam no mesmo
     temporário — a primeira terminava em ENOENT e perdia o conteúdo. */
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  fs.mkdirSync(path.dirname(file), {recursive: true});
  let fd;
  try {
    fd = fs.openSync(tmp, 'w');
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
  } catch (error) {
    /* Falha de disco no meio (#falhas): o temporário sai junto — a nova
       tentativa não acumula lixo ao lado do arquivo, que fica intacto. */
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* já fechado */ }
    try { fs.unlinkSync(tmp); } catch { /* o próximo run reconhece o temporário velho */ }
    throw error;
  }
  try {
    renameWithWindowsRetry(tmp, file, deps);
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch { /* o próximo run reconhece o temporário velho */ }
    throw error;
  }
  fsyncDirBestEffort(path.dirname(file));
}

/* O rename só é durável quando o diretório também descarrega; onde a
   plataforma não deixa fsync em diretório (Windows), o rename já basta. */
function fsyncDirBestEffort(dir) {
  let fd;
  try {
    fd = fs.openSync(dir, 'r');
    fs.fsyncSync(fd);
  } catch { /* sem fsync de diretório nesta plataforma */ } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* já fechado */ }
  }
}

/* No Windows, antivírus e indexador seguram por instantes um arquivo recém-lido
   ou recém-escrito, e o rename falha com EPERM, EACCES ou EBUSY (visto na CI do
   481e2bb, na restauração de backup). Nos outros sistemas esses erros são
   permanentes e sobem na hora. */
const WINDOWS_TRANSIENT_RENAME_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const WINDOWS_RENAME_ATTEMPTS = 8;
const WINDOWS_RENAME_WAIT_MS = 50;

function waitBlocking(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Renomeia; no Windows repete por até cerca de 1,4 s quando o arquivo está
 * preso por outro processo.
 * @param {string} from caminho atual
 * @param {string} to caminho final
 * @param {{platform?: string, rename?: (from: string, to: string) => void, wait?: (ms: number) => void}} [deps]
 * @returns {void}
 * @example renameWithWindowsRetry('/runtime/a.json.tmp', '/runtime/a.json')
 */
function renameWithWindowsRetry(from, to, {platform = process.platform, rename = fs.renameSync, wait = waitBlocking} = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      rename(from, to);
      return;
    } catch (error) {
      const transient = platform === 'win32' && WINDOWS_TRANSIENT_RENAME_CODES.has(error.code);
      if (!transient || attempt >= WINDOWS_RENAME_ATTEMPTS) throw error;
      wait(WINDOWS_RENAME_WAIT_MS * attempt);
    }
  }
}

module.exports = {readJson, atomicWrite, renameWithWindowsRetry};
