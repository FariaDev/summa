// @ts-check
'use strict';

/* Notas do tutor (#91): `Notas/<título>.md` dentro da matéria (ou do
   workspace da sessão Livre).
 *
 * O núcleo Bend (`core/tutornotes.bend` → `src/generated/tutornotes.core.js`)
 * decide o invariante: o caminho é SEMPRE relativo e começa em `Notas/`;
 * título vazio, com `..`, com separador ou com quebra de linha é recusado.
 * Aqui fica só o I/O do sistema:
 *
 *   - `realpath` da raiz e de `Notas/`; pasta que virou link é recusada;
 *   - o nome do arquivo é saneado uma vez (a colisão usa a sequência do
 *     núcleo: `-2`, `-3`, …);
 *   - o conteúdo vai para um temporário `O_EXCL` e é publicado por link
 *     exclusivo (ou cópia exclusiva onde o link não existe);
 *   - nunca sobrescreve: nome tomado avança a tentativa.
 *
 * O chamador entrega a raiz já resolvida pelo host (matéria ou Livre); esta
 * função não amplia escopo e não lê o config. */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const core = require('../generated/tutornotes.core.js').default;
const {toNat} = require('../bend-nat.mjs');
const {message} = require('../i18n.mjs');

const MAX_ATTEMPTS = 500;
const MAX_CONTENT = Number(core.maxContent());
const MAX_READ_BYTES = 4 * MAX_CONTENT;
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Nome de arquivo seguro a partir do título. Mantém o título legível, tira
 * controles e separadores e corta no teto do núcleo. Título que só tem
 * caractere inseguro vira vazio — o núcleo recusa.
 * @param {unknown} raw
 * @returns {string}
 * @example noteStem('  Derivadas: regra  ') // 'Derivadas- regra'
 */
function noteStem(raw) {
  let text = String(raw ?? '').normalize('NFC')
    // eslint-disable-next-line no-control-regex -- tirar caracteres de controle é o propósito
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\-\s]+/, '')
    .replace(/[.\-\s]+$/, '');
  if (WINDOWS_RESERVED.test(text)) text = `_${text}`;
  const limit = Number(core.maxTitle());
  if (text.length > limit) text = text.slice(0, limit).replace(/[.\-\s]+$/, '');
  return text;
}

function assertRoot(root, {realpathSync, rejectLink = false}) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw Error(message('err.note.badRoot'));
  if (rejectLink && fs.lstatSync(path.resolve(root)).isSymbolicLink()) throw Error(message('err.note.badRoot'));
  const real = realpathSync(root);
  const stats = fs.lstatSync(real);
  if (!stats.isDirectory() || stats.isSymbolicLink()) throw Error(message('err.note.badRoot'));
  return real;
}

function notesDirectory(rootReal, create = true) {
  const folder = String(core.folder());
  const dir = path.join(rootReal, folder);
  if (create) fs.mkdirSync(dir, {recursive: true});
  const link = fs.lstatSync(dir, {throwIfNoEntry: false});
  if (!link) return null;
  if (!link.isDirectory() || link.isSymbolicLink()) throw Error(message('err.note.badRoot'));
  if (fs.realpathSync(dir) !== path.join(rootReal, folder)) throw Error(message('err.note.badRoot'));
  return dir;
}

function noteFile(dir, rel) {
  if (!dir || typeof rel !== 'string') throw Error(message('err.note.badPath'));
  const prefix = `${core.folder()}/`;
  const stem = rel.startsWith(prefix) && rel.endsWith('.md') ? rel.slice(prefix.length, -3) : '';
  const base = core.noteTarget('', stem);
  const copy = /^(.*)-([2-9]|[1-9][0-9]{1,2})$/.exec(stem);
  const target = base.$ === 'NoteTarget.Ok' && base.rel === rel ? base
    : copy ? core.noteTargetAt('', copy[1], toNat(Number(copy[2]) - 1)) : null;
  if (!target || target.$ !== 'NoteTarget.Ok' || target.rel !== rel) throw Error(message('err.note.badPath'));
  const file = path.join(dir, stem + '.md');
  const stat = fs.lstatSync(file, {throwIfNoEntry:false});
  if (!stat?.isFile() || stat.isSymbolicLink() || stat.size > MAX_READ_BYTES || fs.realpathSync(file) !== file) {
    throw Error(message('err.note.badPath'));
  }
  return {file, stat, title:stem};
}

/** Lista somente os Markdown legíveis na pasta Notas da matéria.
 * @param {string} root
 * @example listCourseNotes('/vault/Courses/Álgebra');
 */
function listCourseNotes(root) {
  const dir = notesDirectory(assertRoot(root, {realpathSync:fs.realpathSync, rejectLink:true}), false);
  if (!dir) return [];
  return fs.readdirSync(dir).flatMap(name => {
    const rel = `${core.folder()}/${name}`;
    try {
      const {file, title, stat} = noteFile(dir, rel);
      if (stat.size > MAX_CONTENT) readContent(file, stat);
      return [{rel, title, mtime:stat.mtimeMs}];
    } catch { return []; }
  });
}

/** @param {Buffer|string} bytes */
function contentRevision(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function readContent(file, stat) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size > MAX_READ_BYTES) {
      throw Error(message('err.note.badPath'));
    }
    const bytes = Buffer.allocUnsafe(MAX_READ_BYTES + 1);
    const count = fs.readSync(fd, bytes, 0, bytes.length, 0);
    if (count > MAX_READ_BYTES) throw Error(message('err.note.badPath'));
    const content = bytes.toString('utf8', 0, count);
    if (content.length > MAX_CONTENT) throw Error(message('err.note.badPath'));
    return {content, revision:contentRevision(bytes.subarray(0, count))};
  } finally { fs.closeSync(fd); }
}

/** Lê uma nota direta, sem devolver conteúdo de links ou arquivos acima do teto.
 * @param {string} root @param {string} rel @param {string} [vault]
 * @example readCourseNote('/vault/Courses/Álgebra', 'Notas/Polinômios.md', '/vault');
 */
function readCourseNote(root, rel, vault) {
  const dir = notesDirectory(assertRoot(root, {realpathSync:fs.realpathSync, rejectLink:true}), false);
  const {file, stat, title} = noteFile(dir, rel);
  const {content, revision} = readContent(file, stat);
  let displayPath = rel;
  if (vault && fs.existsSync(vault)) {
    const relative = path.relative(fs.realpathSync(vault), file);
    if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
      displayPath = relative.split(path.sep).join('/');
    }
  }
  return {title, rel, path:file, displayPath, content, mtime:stat.mtimeMs, revision};
}

/**
 * Regrava o texto de uma nota que já existe na pasta Notas (editar no Caderno,
 * pedido de 2026-12-04). Mesmas guardas da leitura (caminho relativo validado
 * pelo núcleo, sem link, dentro do teto); a troca é atômica (temporário na
 * mesma pasta + rename). A revisão da leitura detecta alterações mesmo
 * quando o mtime não muda; sem revisão, confere o mtime da leitura.
 * @param {string} root @param {string} rel @param {unknown} content @param {unknown} expectedMtime
 * @param {{revision?: unknown, writeTemporary?: typeof writeTemporary}} [options]
 * @returns {{rel: string, title: string, mtime: number, revision: string}}
 * @example updateCourseNote('/vault/Courses/Álgebra', 'Notas/Polinômios.md', '# Polinômios', 1733350000000);
 */
function updateCourseNote(root, rel, content, expectedMtime, {revision, writeTemporary: write = writeTemporary} = {}) {
  const text = typeof content === 'string' ? content : '';
  if (!text.trim() || text.length > MAX_CONTENT) throw Error(message('err.note.badContent', {max: MAX_CONTENT}));
  const dir = notesDirectory(assertRoot(root, {realpathSync:fs.realpathSync, rejectLink:true}), false);
  const {file, stat, title} = noteFile(dir, rel);
  const unchanged = revision === undefined
    ? typeof expectedMtime === 'number' && stat.mtimeMs === expectedMtime
    : readContent(file, stat).revision === revision;
  if (!unchanged) throw Error(message('err.note.changed'));
  const temporary = write(dir, text);
  try {
    fs.renameSync(temporary, file);
  } catch (error) {
    try { fs.rmSync(temporary, {force: true}); } catch { /* já foi */ }
    throw error;
  }
  const saved = fs.lstatSync(file);
  if (!saved.isFile() || saved.isSymbolicLink()) throw Error(message('err.note.badPath'));
  return {rel, title, mtime: saved.mtimeMs, revision:contentRevision(text)};
}

/** Verifica a referência `note:` de um cartão na pasta da própria matéria.
 * @param {string} root @param {string} reference
 * @example noteReferenceExists('/vault/Courses/Álgebra', 'note:Notas/Polinômios.md');
 */
function noteReferenceExists(root, reference) {
  if (!root || !reference.startsWith('note:')) return false;
  try {
    readCourseNote(root, reference.slice(5));
    return true;
  } catch { return false; }
}

/* Publica o temporário sem NUNCA sobrescrever: link exclusivo e, onde ele não
   existe, cópia exclusiva. Devolve false quando o nome foi tomado. */
function commitExclusive(temporary, target) {
  try {
    fs.linkSync(temporary, target);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    if (!['EPERM', 'EXDEV', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code)) throw error;
  }
  try {
    fs.copyFileSync(temporary, target, fs.constants.COPYFILE_EXCL);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
}

function writeTemporary(dir, content) {
  const temporary = path.join(dir, `.mesa-note-${crypto.randomUUID()}.tmp`);
  let fd = null;
  try {
    fd = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(fd, content);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    return temporary;
  } catch (error) {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* já foi */ } }
    try { fs.rmSync(temporary, {force: true}); } catch { /* já foi */ }
    throw error;
  }
}

/**
 * Grava a nota e devolve o nome/caminho reais. Nunca sobrescreve e nunca sai
 * da raiz recebida.
 * @param {{root: string, title: unknown, content: unknown, writeTemporary?: typeof writeTemporary,
 *   realpathSync?: typeof fs.realpathSync}} options
 * @returns {{saved: true, title: string, name: string, rel: string, path: string, bytes: number}}
 * @example saveNote({root: '/c', title: 'Limites', content: '# a'})
 */
function saveNote({root, title, content, writeTemporary: write = writeTemporary, realpathSync = fs.realpathSync}) {
  const trimmed = typeof title === 'string' ? title.trim() : '';
  const text = typeof content === 'string' ? content : '';
  if (!text.trim() || text.length > MAX_CONTENT) throw Error(message('err.note.badContent', {max: MAX_CONTENT}));
  if (!trimmed || core.noteTarget('', trimmed).$ === 'NoteTarget.Refused') throw Error(message('err.note.badTitle', {max: Number(core.maxTitle())}));
  const stem = noteStem(trimmed);
  if (!stem || core.noteTarget('', stem).$ === 'NoteTarget.Refused') throw Error(message('err.note.badTitle', {max: Number(core.maxTitle())}));

  const rootReal = assertRoot(root, {realpathSync});
  const dir = notesDirectory(rootReal);
  if (!dir) throw Error(message('err.note.badRoot'));

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const target = core.noteTargetAt(rootReal, stem, toNat(attempt));
    if (target.$ === 'NoteTarget.Refused') throw Error(message('err.note.badTitle', {max: Number(core.maxTitle())}));
    const rel = target.rel;
    const file = path.join(rootReal, rel);
    if (!file.startsWith(rootReal + path.sep)) throw Error(message('err.note.badRoot'));
    if (fs.lstatSync(file, {throwIfNoEntry: false})) continue;

    const temporary = write(dir, text);
    let committed;
    try {
      committed = commitExclusive(temporary, file);
    } finally {
      try { fs.rmSync(temporary, {force: true}); } catch { /* já foi */ }
    }
    if (!committed) continue;
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error(message('err.note.badRoot'));
    if (fs.realpathSync(file) !== file) throw Error(message('err.note.badRoot'));
    return {saved: true, title: stem, name: path.basename(file), rel, path: file, bytes: stat.size};
  }
  throw Error(message('err.note.noName'));
}

module.exports = {MAX_ATTEMPTS, noteStem, saveNote, listCourseNotes, readCourseNote, updateCourseNote, noteReferenceExists};
