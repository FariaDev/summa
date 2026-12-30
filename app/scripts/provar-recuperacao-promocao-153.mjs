// @ts-check
/* Par de recuperação de promoção com a 1.5.3 real:
   - extrai a referência fornecida (desk/ da tag v1.5.3) e roda o
     `recoverFreePromotions` REAL em cenários sintéticos;
   - roda a orquestração do porte (`recuperarPromocoes` + `criarSessoesLivres`)
     com deps ligados ao MESMO tipo de pasta temporária (fs real), emulando
     os comandos Rust equivalentes (journal do porte, commit/desfazer com as
     mesmas guardas de `promocao.rs`, stat, config/desk);
   - compara árvore visível (destino/palco), conteúdo, config, desk, registros
     (promoção), diários restantes e linhas de log.
   Uso: node scripts/provar-recuperacao-promocao-153.mjs <pasta-extraida-da-1.5.3>
   Só dados sintéticos em pasta temporária; a pasta temporária é apagada.
   Nenhuma pasta real do aluno ou do app é tocada. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {criarMateriaisLivres} from '../casca-real/livre-materiais.mjs';

const dir153 = process.argv[2];
if (!dir153) {
  console.error('uso: node scripts/provar-recuperacao-promocao-153.mjs <pasta-extraida-da-1.5.3>');
  process.exit(2);
}
const caminhoBoot153 = path.resolve(dir153, 'desk', 'free-boot-recovery.cjs');
const caminhoStore153 = path.resolve(dir153, 'desk', 'free-workspaces.cjs');
if (!fs.existsSync(caminhoBoot153) || !fs.existsSync(caminhoStore153)) {
  console.error(`1.5.3 não encontrada em ${path.resolve(dir153, 'desk')} (extraia com: git -C ~/Developer/summa archive v1.5.3 desk | tar -x -C <tmp>)`);
  process.exit(2);
}
const require153 = createRequire(import.meta.url);
const {recoverFreePromotions: recoverFreePromotions153} = require153(caminhoBoot153);
const free153 = require153(caminhoStore153);
/* O par compara as linhas de log cruas: a 1.5.3 grava a chave crua da mensagem
   marcada no meio da linha (o `logText` só traduz texto que COMEÇA na marca) e
   o porte grava o mesmo formato, com a marca U+E000. */

const PDF = Buffer.from('%PDF-1.4\nAula sintetica de optica\n%%EOF\n', 'latin1');
const SHA_PDF = crypto.createHash('sha256').update(PDF).digest('hex');
const AT = '2026-01-01T12:00:00.000Z';
const FOLDER = 'Fisica-Nova';
const CURSO_ID = 'curso-novo-1';
const CURSO_NOME = 'Física Nova';

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}
function lstat(caminho) {
  try { return fs.lstatSync(caminho); } catch (erro) { if (erro && erro.code === 'ENOENT') return undefined; throw erro; }
}
function escreverAtomico(caminho, bytes) {
  fs.mkdirSync(path.dirname(caminho), {recursive: true});
  const tmp = `${caminho}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, caminho);
}
function bufferOuTexto(valor) {
  return Buffer.isBuffer(valor) ? valor : Buffer.from(String(valor), 'utf8');
}
function textoConfig(objeto) {
  return Buffer.from(`${JSON.stringify(objeto, null, 2)}\n`, 'utf8');
}
function textoDesk(objeto) {
  return Buffer.from(JSON.stringify(objeto), 'utf8');
}

function criarPlano(root, token, opcoes = {}) {
  const parentDir = path.join(root, 'destino');
  const status = opcoes.status || 'prepared';
  const promovido = status === 'promoted';
  return {
    status,
    token,
    folderName: FOLDER,
    folderPath: path.join(parentDir, FOLDER),
    parentDir,
    stagingPath: promovido ? '' : path.join(parentDir, `.mesa-free-staging-${token}`),
    materials: [{name: 'Aula.pdf', bytes: PDF.length, sha256: SHA_PDF}],
    at: AT,
    courseId: opcoes.courseId || '',
    courseName: opcoes.courseName || '',
  };
}

function criarRegistro(root, id, promotion) {
  return {
    version: 2,
    id,
    title: `Sessão ${id}`,
    draft: '',
    nativePath: path.join(root, 'free', id, 'native.jsonl'),
    materials: [{
      id: `m_${id}`,
      name: 'Aula.pdf',
      path: path.join(root, 'free', id, 'materials', 'Aula.pdf'),
      kind: 'imported',
      bytes: PDF.length,
      sha256: SHA_PDF,
      addedAt: AT,
    }],
    promotion,
    rev: 1,
    createdAt: AT,
    updatedAt: AT,
  };
}

function criarPalco(plan) {
  const dir = path.join(plan.stagingPath, 'materials');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'Aula.pdf'), PDF);
}
function criarPasta(plan) {
  const dir = path.join(plan.folderPath, 'materials');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'Aula.pdf'), PDF);
}

function gravarWorkspace153(root, record) {
  const dir = path.join(root, 'free', record.id);
  fs.mkdirSync(path.join(dir, 'materials'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'materials', 'Aula.pdf'), PDF);
  fs.writeFileSync(path.join(dir, 'workspace.json'), JSON.stringify(record, null, 1) + '\n');
}

function escreverDiario153(root, cfg) {
  const dir = path.join(root, 'free-promotions', cfg.token);
  fs.mkdirSync(path.join(dir, 'backups'), {recursive: true});
  const files = {};
  for (const rotulo of ['desk', 'config']) {
    const file = path.join(root, rotulo === 'desk' ? 'desk.json' : 'config.json');
    const backup = path.join(dir, 'backups', rotulo);
    fs.writeFileSync(backup, rotulo === 'desk' ? cfg.deskOriginal : cfg.configOriginal);
    files[rotulo] = {file, backup, existed: true, sha256: sha256(fs.readFileSync(backup))};
  }
  const journal = {
    version: 1,
    token: cfg.token,
    freeSessionId: cfg.record.id,
    courseId: cfg.courseId,
    courseName: cfg.courseName,
    folderPath: cfg.plan.folderPath,
    folderName: cfg.plan.folderName,
    stagingPath: cfg.plan.stagingPath,
    parentDir: cfg.plan.parentDir,
    nativePath: cfg.record.nativePath,
    activeCourseId: cfg.courseId,
    activeSession: cfg.record.nativePath,
    engine: 'opencode',
    descriptorFile: '',
    configFile: path.join(root, 'config.json'),
    deskFile: path.join(root, 'desk.json'),
    courseEntry: {id: cfg.courseId, name: cfg.courseName, path: cfg.plan.folderPath},
    courseState: {session: cfg.record.nativePath, pdfs: []},
    files,
    phase: cfg.phase,
    createdAt: AT,
    updatedAt: AT,
  };
  fs.writeFileSync(path.join(dir, 'journal.json'), JSON.stringify(journal, null, 1) + '\n');
  if (cfg.faltandoBackup) fs.rmSync(path.join(dir, 'backups', cfg.faltandoBackup), {force: true});
}

function escreverDiarioPorte(root, cfg) {
  const dir = path.join(root, 'free-promotions', cfg.token);
  fs.mkdirSync(path.join(dir, 'backups'), {recursive: true});
  const arquivos = [];
  for (const rotulo of ['desk', 'config']) {
    const caminho = path.join(root, rotulo === 'desk' ? 'desk.json' : 'config.json');
    const backupRel = `backups/${rotulo}`;
    fs.writeFileSync(path.join(dir, backupRel), rotulo === 'desk' ? cfg.deskOriginal : cfg.configOriginal);
    arquivos.push({rotulo, caminho, existed: true, backup: backupRel});
  }
  const journal = {
    versao: 1,
    token: cfg.token,
    fase: cfg.phase,
    arquivos,
    registro: {
      courseEntry: {id: cfg.courseId, name: cfg.courseName, path: cfg.plan.folderPath},
      courseId: cfg.courseId,
      courseName: cfg.courseName,
      courseState: {session: cfg.record.nativePath, pdfs: []},
      plano: cfg.plan,
      sessaoId: cfg.record.id,
      nativePath: cfg.record.nativePath,
      configFile: path.join(root, 'config.json'),
      deskFile: path.join(root, 'desk.json'),
      descriptorFile: '',
      activeCourseId: cfg.courseId,
      activeSession: cfg.record.nativePath,
    },
  };
  fs.writeFileSync(path.join(dir, 'journal.json'), JSON.stringify(journal, null, 2));
  if (cfg.faltandoBackup) fs.rmSync(path.join(dir, 'backups', cfg.faltandoBackup), {force: true});
}

function escreverDiarioInvalido(root, token) {
  const dir = path.join(root, 'free-promotions', token);
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'journal.json'), '{quebrado');
}

/* ---------- emulação dos comandos Rust do porte sobre fs real ---------- */

const FASES_PORTE = new Set(['prepared', 'applying', 'committing', 'committed']);
function tokenValidoPorte(token) {
  return /^[0-9a-f]{16,64}$/.test(token);
}
function lerJournalPorte(dir) {
  const caminho = path.join(dir, 'journal.json');
  const valor = JSON.parse(fs.readFileSync(caminho, 'utf8'));
  const token = path.basename(dir);
  const ok = valor && typeof valor === 'object' && !Array.isArray(valor)
    && valor.versao === 1 && valor.token === token && FASES_PORTE.has(valor.fase)
    && Array.isArray(valor.arquivos) && valor.arquivos.length > 0
    && Boolean(valor.registro?.sessaoId) && Boolean(valor.registro?.courseId)
    && path.isAbsolute(String(valor.registro?.plano?.folderPath || ''));
  if (!ok) throw new Error(`journal ${caminho} é inválido`);
  return valor;
}
function listarDiariosPorte(root) {
  const raiz = path.join(root, 'free-promotions');
  if (!lstat(raiz)) return [];
  const tokens = fs.readdirSync(raiz, {withFileTypes: true})
    .filter((e) => e.isDirectory() && tokenValidoPorte(e.name))
    .map((e) => e.name)
    .sort();
  return tokens.map((token) => {
    try {
      const journal = lerJournalPorte(path.join(raiz, token));
      return {token, journal};
    } catch {
      return {token, invalido: true};
    }
  });
}
function restaurarDiarioPorte(root, token) {
  const dir = path.join(root, 'free-promotions', token);
  const journal = lerJournalPorte(dir); // lança se ausente/inválido
  for (const arquivo of journal.arquivos) {
    const rotulo = String(arquivo.rotulo || '?');
    const caminho = String(arquivo.caminho || '');
    if (!path.isAbsolute(caminho)) throw new Error(`arquivo ${rotulo} com caminho inválido`);
    fs.mkdirSync(path.dirname(caminho), {recursive: true});
    if (arquivo.existed === true) {
      const backupRel = String(arquivo.backup || '');
      const backup = path.join(dir, backupRel);
      const metaBackup = lstat(backup);
      if (!metaBackup || !metaBackup.isFile()) {
        const nomeArquivo = path.basename(caminho);
        const nomeBackup = backupRel ? path.basename(backupRel) : '—';
        throw new Error(`backup ausente de ${nomeArquivo}: esperado arquivo em ${nomeBackup}`);
      }
      escreverAtomico(caminho, fs.readFileSync(backup));
    } else {
      const meta = lstat(caminho);
      if (meta) {
        if (meta.isDirectory()) throw new Error(`apagar ${caminho} (criado na transação) falhou: é uma pasta`);
        fs.rmSync(caminho, {force: true});
      }
    }
  }
}
function concluirDiarioPorte(root, token) {
  const dir = path.join(root, 'free-promotions', token);
  lerJournalPorte(dir);
  fs.rmSync(dir, {recursive: true, force: true});
}
function mesmoPai(paiDoAlvo, parentDir) {
  if (paiDoAlvo === parentDir) return true;
  try { return fs.realpathSync(paiDoAlvo) === fs.realpathSync(parentDir); } catch { return false; }
}
function verificarPastaPromovida(pasta, materiais) {
  const meta = lstat(pasta);
  if (!meta || !meta.isDirectory() || meta.isSymbolicLink()) {
    throw new Error('pasta promovida não confere; nada foi apagado');
  }
  const entradas = fs.readdirSync(pasta).sort();
  if (entradas.length !== 1 || entradas[0] !== 'materials') {
    throw new Error('a pasta de destino tem conteúdo inesperado; nada foi apagado');
  }
  const materiaisDir = path.join(pasta, 'materials');
  let nomes;
  try { nomes = fs.readdirSync(materiaisDir).sort(); } catch { throw new Error('a pasta de destino tem conteúdo inesperado; nada foi apagado'); }
  const esperados = materiais.map((m) => m.name).sort();
  if (nomes.length !== esperados.length || nomes.some((nome, i) => nome !== esperados[i])) {
    throw new Error('a pasta de destino tem arquivos inesperados; nada foi apagado');
  }
  for (const material of materiais) {
    const arquivo = path.join(materiaisDir, material.name);
    const metaArquivo = lstat(arquivo);
    if (!metaArquivo || !metaArquivo.isFile() || metaArquivo.isSymbolicLink()) {
      throw new Error('arquivo promovido não confere; nada foi apagado');
    }
    if (sha256(fs.readFileSync(arquivo)) !== String(material.sha256).toLowerCase()) {
      throw new Error('arquivo promovido mudou; nada foi apagado');
    }
  }
}
function conferirPlanoPorte(plano) {
  const nome = path.basename(plano.stagingPath);
  const guardado = mesmoPai(path.dirname(plano.stagingPath), plano.parentDir)
    && nome.startsWith('.mesa-free-staging-') && nome.length > '.mesa-free-staging-'.length;
  if (!guardado) throw new Error('staging fora da pasta autorizada');
  if (path.dirname(plano.folderPath) !== plano.parentDir) throw new Error('caminho escapa da pasta autorizada');
}
function removerPalcoGuardado(plano) {
  const palco = plano.stagingPath;
  const parentDir = plano.parentDir;
  if (!palco) throw new Error('staging fora da pasta autorizada; nada foi apagado');
  const pai = path.dirname(palco);
  const nome = path.basename(palco);
  if (!mesmoPai(pai, parentDir) || !nome.startsWith('.mesa-free-staging-') || nome.length <= '.mesa-free-staging-'.length) {
    throw new Error('staging fora da pasta autorizada; nada foi apagado');
  }
  const meta = lstat(palco);
  if (!meta) return;
  if (meta.isSymbolicLink()) { fs.rmSync(palco, {force: true}); return; }
  if (!meta.isDirectory()) throw new Error('staging não é pasta; nada foi apagado');
  fs.rmSync(palco, {recursive: true, force: false});
}
function commitPromocaoPorte(plano) {
  const palco = plano.stagingPath;
  const pasta = plano.folderPath;
  if (!paiValido(pasta, plano.parentDir, plano.folderName)) throw new Error('pasta de destino fora da pasta autorizada; nada foi apagado');
  const palcoExiste = Boolean(lstat(palco));
  const pastaExiste = Boolean(lstat(pasta));
  if (palcoExiste && pastaExiste) {
    throw new Error('staging e pasta de destino existem ao mesmo tempo; resolva antes de confirmar');
  }
  if (!palcoExiste && !pastaExiste) {
    throw new Error(plano.status === 'prepared'
      ? 'staging da promoção sumiu; desfaça e prepare de novo'
      : 'transação de promoção sem staging nem destino; desfaça e prepare de novo');
  }
  if (palcoExiste) {
    const meta = lstat(palco);
    if (!meta || !meta.isDirectory() || meta.isSymbolicLink()) {
      throw new Error('staging da promoção sumiu; desfaça e prepare de novo');
    }
    fs.renameSync(palco, pasta);
  }
  verificarPastaPromovida(pasta, plano.materials);
}
function paiValido(pasta, parentDir, folderName) {
  return path.dirname(pasta) === parentDir && path.basename(pasta) === folderName;
}
function desfazerPromocaoDiscoPorte(plano) {
  if (plano.status === 'promoted' || plano.status === 'committing') {
    if (plano.folderPath) {
      const pasta = plano.folderPath;
      if (lstat(pasta)) {
        if (!paiValido(pasta, plano.parentDir, plano.folderName)) {
          throw new Error('pasta de destino fora da pasta autorizada; nada foi apagado');
        }
        verificarPastaPromovida(pasta, plano.materials);
        fs.rmSync(pasta, {recursive: true, force: false});
      }
    }
    if (plano.stagingPath) removerPalcoGuardado(plano);
    return;
  }
  removerPalcoGuardado(plano);
}

function criarHarnessPorte(root, records, logs) {
  const configFile = path.join(root, 'config.json');
  const deskFile = path.join(root, 'desk.json');
  const estadoFree = path.join(root, 'estado-free.json');
  const depsSessoes = {
    gravarEstado: async (bruto) => { fs.writeFileSync(estadoFree, JSON.stringify(bruto)); },
    agoraIso: () => AT,
    novoId: () => 'sintetico-novo-id',
    novoCaminhoNativo: async (_engine, id) => path.join(root, 'free', id, 'native.jsonl'),
    enginePadrao: () => 'opencode',
    enginesVisiveis: () => ['opencode'],
    registrarReal: () => {},
    registrarChamada: () => {},
  };
  const sessoes = criarSessoesLivres(depsSessoes);
  sessoes.restaurar({activeId: Object.keys(records)[0] || '', sessions: {}, workspaces: records});
  const deps = {
    lerAlvoPromocao: async (caminho) => {
      const meta = lstat(caminho);
      return {existe: Boolean(meta), pasta: Boolean(meta?.isDirectory())};
    },
    conferirPlanoPromocao: async (plano) => conferirPlanoPorte(plano),
    devolverPalcoPromocao: async (plano) => fs.renameSync(plano.folderPath, plano.stagingPath),
    lerConfigJson: async () => JSON.parse(fs.readFileSync(configFile, 'utf8')),
    gravarConfigJson: async (config) => { fs.writeFileSync(configFile, JSON.stringify(config, null, 2)); },
    lerDesk: () => JSON.parse(fs.readFileSync(deskFile, 'utf8')),
    gravarDesk: async (desk) => { fs.writeFileSync(deskFile, JSON.stringify(desk)); },
    listarDiarios: async () => listarDiariosPorte(root),
    restaurarDiario: async (token) => restaurarDiarioPorte(root, token),
    marcarDiario: async (token, fase) => {
      const dir = path.join(root, 'free-promotions', token);
      const journal = lerJournalPorte(dir);
      journal.fase = fase;
      fs.writeFileSync(path.join(dir, 'journal.json'), JSON.stringify(journal, null, 2));
    },
    concluirDiario: async (token) => concluirDiarioPorte(root, token),
    commitPromocao: async (plano) => { commitPromocaoPorte(plano); return plano; },
    desfazerPromocaoDisco: async (plano) => { desfazerPromocaoDiscoPorte(plano); },
    adotarPromocao: async () => {},
    agoraIso: () => AT,
    caminhosDiario: () => ({config: configFile, desk: deskFile, descritor: ''}),
    registrarLogFiel: (area, level, msg) => { logs.push({area, level, msg}); },
    registrarReal: () => {},
    registrarChamada: () => {},
  };
  const materiais = criarMateriaisLivres(sessoes, deps);
  return {sessoes, materiais, deps};
}

/* ---------- observação e comparação ---------- */

function retrato(dir) {
  const mapa = new Map();
  const andar = (atual, prefixo) => {
    if (!fs.existsSync(atual)) return;
    for (const entrada of fs.readdirSync(atual, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefixo ? `${prefixo}/${entrada.name}` : entrada.name;
      const cheio = path.join(atual, entrada.name);
      if (entrada.isDirectory()) andar(cheio, rel);
      else if (entrada.isSymbolicLink()) mapa.set(rel, Buffer.from('link'));
      else mapa.set(rel, fs.readFileSync(cheio));
    }
  };
  andar(dir, '');
  return mapa;
}
function descreverRetrato(mapa) {
  return [...mapa.entries()].map(([rel, bytes]) => `${rel} (${bytes.length}B ${sha256(bytes).slice(0, 12)})`).sort();
}
function compararRetratos(a, b) {
  const chaves = [...new Set([...a.keys(), ...b.keys()])].sort();
  const difs = [];
  for (const chave of chaves) {
    const va = a.get(chave), vb = b.get(chave);
    if (!va) difs.push(`só no porte: ${chave}`);
    else if (!vb) difs.push(`só na 1.5.3: ${chave}`);
    else if (!va.equals(vb)) difs.push(`conteúdo difere em ${chave} (153=${sha256(va).slice(0, 12)} porte=${sha256(vb).slice(0, 12)})`);
  }
  return difs;
}
function normalizarPlano(plano) {
  if (!plano) return null;
  return {
    status: plano.status,
    token: plano.token,
    folderName: plano.folderName,
    folderPath: plano.folderPath,
    parentDir: plano.parentDir,
    stagingPath: plano.stagingPath,
    materials: (plano.materials || []).map((m) => ({name: m.name, bytes: m.bytes, sha256: m.sha256})).sort((a, b) => a.name.localeCompare(b.name)),
    courseId: plano.courseId || '',
    courseName: plano.courseName || '',
  };
}
function registros153(root) {
  const saida = {};
  const base = path.join(root, 'free');
  if (!fs.existsSync(base)) return saida;
  for (const id of fs.readdirSync(base).sort()) {
    const arquivo = path.join(base, id, 'workspace.json');
    if (!fs.existsSync(arquivo)) continue;
    const registro = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    saida[id] = {id, nativePath: registro.nativePath || '', promotion: normalizarPlano(registro.promotion)};
  }
  return saida;
}
function registrosPorte(harness) {
  const saida = {};
  for (const registro of harness.sessoes.listar()) {
    saida[registro.id] = {id: registro.id, nativePath: registro.nativePath || '', promotion: normalizarPlano(registro.promotion)};
  }
  return saida;
}
function diariosRestantes(root) {
  const base = path.join(root, 'free-promotions');
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, {withFileTypes: true})
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .map((token) => {
      const arquivo = path.join(base, token, 'journal.json');
      let fase = 'invalido';
      try {
        const json = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
        fase = String(json.fase ?? json.phase ?? '?');
      } catch { /* inválido preservado */ }
      return {token, fase};
    });
}

function executarFixture(side, root, fixture, logs) {
  fs.mkdirSync(path.join(root, 'destino'), {recursive: true});
  fs.mkdirSync(path.join(root, 'free-promotions'), {recursive: true});
  fs.writeFileSync(path.join(root, 'config.json'), fixture.configAtual ?? fixture.configOriginal);
  fs.writeFileSync(path.join(root, 'desk.json'), fixture.deskAtual ?? fixture.deskOriginal);
  for (const plan of fixture.palcos || []) criarPalco(plan);
  for (const plan of fixture.pastas || []) criarPasta(plan);
  for (const [id, record] of Object.entries(fixture.records || {})) {
    if (side === '153') gravarWorkspace153(root, record);
  }
  for (const diario of fixture.diarios || []) {
    if (side === '153') escreverDiario153(root, diario);
    else escreverDiarioPorte(root, diario);
  }
  for (const token of fixture.invalidos || []) escreverDiarioInvalido(root, token);
  for (const extra of fixture.extrasFs || []) extra(root);
  return fixture;
}

function normalizarRoot(valor, root) {
  return JSON.parse(JSON.stringify(valor).split(root).join('<ROOT>'));
}
function textoNormalizadoRoot(bytes, root) {
  return bytes.toString('utf8').split(root).join('<ROOT>');
}

async function rodarCenario(nome, fabricar) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), `summa-par-recup-${nome.replace(/[^a-z0-9]+/gi, '-')}-`));
  const root153 = path.join(raiz, 'lado153');
  const rootPorte = path.join(raiz, 'ladoPorte');
  fs.mkdirSync(root153, {recursive: true});
  fs.mkdirSync(rootPorte, {recursive: true});
  const fix153 = fabricar(root153);
  const fixPorte = fabricar(rootPorte);
  const logs153 = [];
  const logsPorte = [];

  /* 1.5.3 real */
  const store153Original = free153.commitPromotion;
  executarFixture('153', root153, fix153, logs153);
  if (fix153.patch153) fix153.patch153({store: free153, logs: logs153, root: root153});
  try {
    const configLido = JSON.parse(fs.readFileSync(path.join(root153, 'config.json'), 'utf8'));
    recoverFreePromotions153({runtime: root153, config: configLido, log: (line) => logs153.push({area: 'free', level: 'info', msg: line})});
  } finally {
    free153.commitPromotion = store153Original;
  }

  /* porte */
  executarFixture('porte', rootPorte, fixPorte, logsPorte);
  const harness = criarHarnessPorte(rootPorte, fixPorte.records || {}, logsPorte);
  if (fixPorte.patchPorte) fixPorte.patchPorte(harness, rootPorte);
  let erroPorte = null;
  try {
    await harness.materiais.recuperarPromocoes();
  } catch (erro) {
    erroPorte = erro instanceof Error ? erro.message : String(erro);
  }

  const obs153 = {
    destino: retrato(path.join(root153, 'destino')),
    config: fs.readFileSync(path.join(root153, 'config.json')),
    desk: fs.readFileSync(path.join(root153, 'desk.json')),
    registros: registros153(root153),
    diarios: diariosRestantes(root153),
    logs: logs153.map((l) => l.msg),
  };
  const obsPorte = {
    destino: retrato(path.join(rootPorte, 'destino')),
    config: fs.readFileSync(path.join(rootPorte, 'config.json')),
    desk: fs.readFileSync(path.join(rootPorte, 'desk.json')),
    registros: registrosPorte(harness),
    diarios: diariosRestantes(rootPorte),
    logs: logsPorte.map((l) => l.msg),
  };

  const logs153Norm = obs153.logs.map((l) => l.split(root153).join('<ROOT>'));
  const logsPorteNorm = obsPorte.logs.map((l) => l.split(rootPorte).join('<ROOT>'));
  const registros153Norm = normalizarRoot(obs153.registros, root153);
  const registrosPorteNorm = normalizarRoot(obsPorte.registros, rootPorte);
  const diarios153Norm = normalizarRoot(obs153.diarios, root153);
  const diariosPorteNorm = normalizarRoot(obsPorte.diarios, rootPorte);
  const config153Txt = textoNormalizadoRoot(obs153.config, root153);
  const configPorteTxt = textoNormalizadoRoot(obsPorte.config, rootPorte);
  const desk153Txt = textoNormalizadoRoot(obs153.desk, root153);
  const deskPorteTxt = textoNormalizadoRoot(obsPorte.desk, rootPorte);

  const diffs = [];
  for (const d of compararRetratos(obs153.destino, obsPorte.destino)) diffs.push(`árvore: ${d}`);
  if (JSON.stringify(logs153Norm) !== JSON.stringify(logsPorteNorm)) {
    diffs.push(`logs:\n  153  = ${JSON.stringify(logs153Norm)}\n  porte= ${JSON.stringify(logsPorteNorm)}`);
  }
  let config153Json, configPorteJson;
  try { config153Json = JSON.parse(config153Txt); } catch { config153Json = config153Txt; }
  try { configPorteJson = JSON.parse(configPorteTxt); } catch { configPorteJson = configPorteTxt; }
  if (JSON.stringify(config153Json) !== JSON.stringify(configPorteJson)) {
    diffs.push(`config (JSON):\n  153  = ${JSON.stringify(config153Json)}\n  porte= ${JSON.stringify(configPorteJson)}`);
  }
  let desk153Json, deskPorteJson;
  try { desk153Json = JSON.parse(desk153Txt); } catch { desk153Json = desk153Txt; }
  try { deskPorteJson = JSON.parse(deskPorteTxt); } catch { deskPorteJson = deskPorteTxt; }
  if (JSON.stringify(desk153Json) !== JSON.stringify(deskPorteJson)) {
    diffs.push(`desk (JSON):\n  153  = ${JSON.stringify(desk153Json)}\n  porte= ${JSON.stringify(deskPorteJson)}`);
  }
  if (JSON.stringify(registros153Norm) !== JSON.stringify(registrosPorteNorm)) {
    diffs.push(`registros (promoção):\n  153  = ${JSON.stringify(registros153Norm)}\n  porte= ${JSON.stringify(registrosPorteNorm)}`);
  }
  if (JSON.stringify(diarios153Norm) !== JSON.stringify(diariosPorteNorm)) {
    diffs.push(`diários restantes:\n  153  = ${JSON.stringify(diarios153Norm)}\n  porte= ${JSON.stringify(diariosPorteNorm)}`);
  }
  if (erroPorte) diffs.push(`porte lançou: ${String(erroPorte).split(rootPorte).join('<ROOT>')}`);

  const avisos = [];
  if (config153Txt !== configPorteTxt) avisos.push('config: mesmos dados JSON, bytes diferem (formatação de escrita do porte)');
  if (desk153Txt !== deskPorteTxt) avisos.push('desk: mesmos dados JSON, bytes diferem (formatação de escrita do porte)');

  console.log(`\n=== ${nome} ===`);
  console.log(`árvore destino 1.5.3: ${descreverRetrato(obs153.destino).join(' | ') || '(vazia)'}`);
  console.log(`árvore destino porte: ${descreverRetrato(obsPorte.destino).join(' | ') || '(vazia)'}`);
  console.log(`diários restantes 1.5.3: ${JSON.stringify(obs153.diarios)}`);
  console.log(`diários restantes porte: ${JSON.stringify(obsPorte.diarios)}`);
  console.log(`logs 1.5.3:`); for (const l of logs153Norm) console.log(`  ${l}`);
  console.log(`logs porte:`); for (const l of logsPorteNorm) console.log(`  ${l}`);
  if (avisos.length) console.log(`observações de formato: ${avisos.join('; ')}`);
  if (diffs.length) {
    console.log('DIFERENÇAS:');
    for (const d of diffs) console.log(`  - ${d}`);
  } else {
    console.log('IGUAL (árvore, conteúdo JSON, registros, diários e logs)');
  }
  fs.rmSync(raiz, {recursive: true, force: true});
  return {nome, diffs, avisos};
}

/* ---------- cenários sintéticos ---------- */

function baseConfig() {
  return {vaultPath: '/sintetico', courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
}
function baseDesk() {
  return {courseId: 'mesa-free', session: 'sessao-livre', courseStates: {}};
}
function copiar(objeto) { return JSON.parse(JSON.stringify(objeto)); }

const cenarios = [
  ['inválido + válido', (root) => {
    const tokenValido = 'b'.repeat(32);
    const tokenInvalido = '0'.repeat(32);
    const plan = criarPlano(root, tokenValido);
    const record = criarRegistro(root, 's1', plan);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    const configAtual = textoConfig({...baseConfig(), courses: [...baseConfig().courses, {id: 'curso-x', name: 'X', path: plan.folderPath}]});
    const deskAtual = textoDesk({...baseDesk(), courseId: 'curso-x'});
    return {
      records: {s1: record}, palcos: [plan], pastas: [],
      configOriginal, deskOriginal, configAtual, deskAtual,
      diarios: [{token: tokenValido, phase: 'applying', plan, record, courseId: 'curso-x', courseName: 'X', configOriginal, deskOriginal}],
      invalidos: [tokenInvalido],
    };
  }],
  ['falha no meio', (root) => {
    const tokenA = 'a'.repeat(32);
    const tokenB = 'b'.repeat(32);
    const planA = criarPlano(root, tokenA);
    const planB = criarPlano(root, tokenB);
    const recordA = criarRegistro(root, 's1', planA);
    const recordB = criarRegistro(root, 's2', planB);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    const configAtual = textoConfig({...baseConfig(), courses: [...baseConfig().courses, {id: 'curso-a', name: 'A', path: planA.folderPath}, {id: 'curso-b', name: 'B', path: planB.folderPath}]});
    const deskAtual = textoDesk({...baseDesk(), courseId: 'curso-a'});
    return {
      records: {s1: recordA, s2: recordB}, palcos: [planA, planB], pastas: [],
      configOriginal, deskOriginal, configAtual, deskAtual,
      diarios: [
        {token: tokenA, phase: 'applying', plan: planA, record: recordA, courseId: 'curso-a', courseName: 'A', configOriginal, deskOriginal, faltandoBackup: 'config'},
        {token: tokenB, phase: 'applying', plan: planB, record: recordB, courseId: 'curso-b', courseName: 'B', configOriginal, deskOriginal},
      ],
    };
  }],
  ['recusa do store', (root) => {
    const token = 'f'.repeat(32);
    const plan = criarPlano(root, token);
    const planRegistro = {...plan, status: 'committing', courseId: CURSO_ID, courseName: CURSO_NOME};
    const record = criarRegistro(root, 's1', planRegistro);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    const configAtual = textoConfig({...baseConfig(), courses: [...baseConfig().courses, {id: CURSO_ID, name: CURSO_NOME, path: plan.folderPath}]});
    const deskAtual = textoDesk({...baseDesk(), courseId: CURSO_ID});
    return {
      records: {s1: record}, palcos: [plan], pastas: [],
      configOriginal, deskOriginal, configAtual, deskAtual,
      diarios: [{token, phase: 'committing', plan, record, courseId: CURSO_ID, courseName: CURSO_NOME, configOriginal, deskOriginal}],
      patch153: ({store}) => { store.commitPromotion = () => { throw new Error('store recusou'); }; },
      patchPorte: (harness) => { harness.deps.commitPromocao = async () => { throw new Error('store recusou'); }; },
    };
  }],
  ['já promovido', (root) => {
    const token = 'c'.repeat(32);
    const planPreparado = criarPlano(root, token);
    const planPromovido = {...planPreparado, status: 'promoted', stagingPath: '', courseId: CURSO_ID, courseName: CURSO_NOME};
    const record = criarRegistro(root, 's1', planPromovido);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    return {
      records: {s1: record}, palcos: [], pastas: [planPreparado],
      configOriginal, deskOriginal,
      diarios: [{token, phase: 'committing', plan: planPreparado, record, courseId: CURSO_ID, courseName: CURSO_NOME, configOriginal, deskOriginal}],
      patch153: ({store}) => { store.commitPromotion = () => { throw new Error('não podia comitar de novo'); }; },
      patchPorte: (harness) => { harness.deps.commitPromocao = async () => { throw new Error('não podia comitar de novo'); }; },
    };
  }],
  ['órfão (staging prepared)', (root) => {
    const token = 'd'.repeat(32);
    const plan = criarPlano(root, token);
    const record = criarRegistro(root, 's1', plan);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    return {
      records: {s1: record}, palcos: [plan], pastas: [],
      configOriginal, deskOriginal, diarios: [],
    };
  }],
  ['órfão preservado (staging estranho)', (root) => {
    const token = 'd'.repeat(32);
    const plan = criarPlano(root, token);
    const record = criarRegistro(root, 's1', plan);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    return {
      records: {s1: record}, palcos: [], pastas: [],
      configOriginal, deskOriginal, diarios: [],
      extrasFs: [(raiz) => {
        fs.mkdirSync(path.dirname(plan.stagingPath), {recursive: true});
        fs.writeFileSync(plan.stagingPath, 'arquivo do usuario no lugar do palco');
      }],
    };
  }],
  ['committing sem diário (recupera)', (root) => {
    const token = 'e'.repeat(32);
    const plan = criarPlano(root, token);
    const planRegistro = {...plan, status: 'committing', courseId: CURSO_ID, courseName: CURSO_NOME};
    const record = criarRegistro(root, 's1', planRegistro);
    const configOriginal = textoConfig({...baseConfig(), courses: [...baseConfig().courses, {id: CURSO_ID, name: CURSO_NOME, path: plan.folderPath}]});
    const deskOriginal = textoDesk(baseDesk());
    return {
      records: {s1: record}, palcos: [plan], pastas: [],
      configOriginal, deskOriginal, diarios: [],
    };
  }],
  ['committing sem diário (matéria desconhecida desfaz)', (root) => {
    const token = 'e'.repeat(32);
    const plan = criarPlano(root, token);
    const planRegistro = {...plan, status: 'committing', courseId: CURSO_ID, courseName: CURSO_NOME};
    const record = criarRegistro(root, 's1', planRegistro);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    return {
      records: {s1: record}, palcos: [plan], pastas: [],
      configOriginal, deskOriginal, diarios: [],
    };
  }],
  ['committing sem diário (conflito preserva)', (root) => {
    const token = 'e'.repeat(32);
    const plan = criarPlano(root, token);
    const planRegistro = {...plan, status: 'committing', courseId: CURSO_ID, courseName: CURSO_NOME};
    const record = criarRegistro(root, 's1', planRegistro);
    const configOriginal = textoConfig(baseConfig());
    const deskOriginal = textoDesk(baseDesk());
    return {
      records: {s1: record}, palcos: [plan], pastas: [plan],
      configOriginal, deskOriginal, diarios: [],
    };
  }],
  /* O registro Livre mora no estado.json do porte: depois da queda entre
     restaurar e desfazer, o Rust deixa o plano em `committing` com a pasta já
     renomeada (`restaurar_o_estado_mantem_os_registros_livre_atuais`). */
  ['queda entre restaurar e desfazer', (root) => cenarioCommitting(root, {pastas: true})],
  ['queda entre restaurar e desfazer, pasta já mexida pelo aluno', (root) => cenarioCommitting(root, {
    pastas: true, extra: (plan) => fs.writeFileSync(path.join(plan.folderPath, 'anotacao.txt'), 'do aluno'),
  })],
  ['destino do aluno apareceu antes do rename', (root) => cenarioCommitting(root, {
    status: 'prepared', palcos: true, extra: (plan) => {
      fs.mkdirSync(plan.folderPath, {recursive: true});
      fs.writeFileSync(path.join(plan.folderPath, 'meu.txt'), 'do aluno');
    },
  })],
  ['diário sem sessão é só preservado', (root) => cenarioCommitting(root, {palcos: true, fase: 'applying', semSessao: true})],
  ['staging trocado por link', (root) => cenarioCommitting(root, {
    semDiario: true, extra: (plan) => fs.symlinkSync(path.join(root, 'free'), plan.stagingPath),
  })],
];

/** Uma sessão com plano aberto e o diário correspondente. */
function cenarioCommitting(root, opcoes) {
  const token = '9'.repeat(32);
  const plan = criarPlano(root, token);
  const status = opcoes.status || 'committing';
  const record = criarRegistro(root, 's1', status === 'committing'
    ? {...plan, status, courseId: CURSO_ID, courseName: CURSO_NOME} : plan);
  const configOriginal = textoConfig(baseConfig());
  const deskOriginal = textoDesk(baseDesk());
  const diario = {
    token, phase: opcoes.fase || 'committing', plan, courseId: CURSO_ID, courseName: CURSO_NOME, configOriginal, deskOriginal,
    record: opcoes.semSessao ? {...record, id: ''} : record,
  };
  return {
    records: {s1: record}, palcos: opcoes.palcos ? [plan] : [], pastas: opcoes.pastas ? [plan] : [],
    configOriginal, deskOriginal, diarios: opcoes.semDiario ? [] : [diario],
    configAtual: opcoes.semSessao ? textoConfig({...baseConfig(), atual: 'do aluno'}) : configOriginal,
    extrasFs: opcoes.extra ? [() => opcoes.extra(plan)] : [],
  };
}

let totalDiferencas = 0;
let totalAvisos = 0;
for (const [nome, fabricar] of cenarios) {
  const resultado = await rodarCenario(nome, fabricar);
  totalDiferencas += resultado.diffs.length;
  totalAvisos += resultado.avisos.length;
}
console.log(`\nResumo do par: ${cenarios.length} cenário(s), ${totalDiferencas} diferença(s) semântica(s), ${totalAvisos} observação(ões) de formato.`);
process.exitCode = totalDiferencas ? 1 : 0;
