// @ts-check
/* Prova de paridade da adoção de pacote importado contra a 1.5.3 REAL.
   Uso: node scripts/provar-adocao-pacote-153.mjs <pasta desk da 1.5.3>
   Roda `adoptPackage` de verdade (`desk/src/study-data/adopt-package.cjs`) e a
   fiação real do porte (`shareImportCourse` no shim + `adocao-pacote.mjs` +
   `config-metodos.mjs`, com os comandos Rust espelhados em disco temporário na
   bancada Node) sobre o MESMO pacote sintético importado, e compara dados
   finais e erros. Casos: sucesso, store já com outras matérias, resume.xopp
   fora das raízes, link simbólico, JSON inválido, conversa fora da pasta,
   falha ao gravar config (tudo volta) e id repetido. Só dados sintéticos em
   pasta temporária; nada do usuário é lido ou escrito. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {LOJAS_ADOCAO, criarFakeInvokeAdocaoNode, subirShimAdocaoNode, caminhoLojaLocalAdocao} from '../tests/apoio-adocao-pacote.mjs';

const ERRO_CONFIG = 'falha sintética ao gravar a configuração';
const CURSO = 'materia-prova-1';
const ORIGEM = 'origem-prova-1';
const RELOGIO = 1700000000000;
const IMPORT_ID_PROVA = '0123456789abcdef0123456789abcdef';
const CLAUDE_ID = '11111111-1111-4111-8111-111111111111';
const OPENCODE_ID = '22222222-2222-4222-8222-222222222222';
const EXISTENTE_ID = '44444444-4444-4444-8444-444444444444';
const UUID_JSON = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const IMAGEM_BYTES = Buffer.from('PNG-SINTETICO-ADOCAO-153', 'utf8');
const IMAGEM_BASE64 = IMAGEM_BYTES.toString('base64');
const IMAGEM_SHA = crypto.createHash('sha256').update(IMAGEM_BYTES).digest('hex');
const IMAGEM_ANEXO = `${IMAGEM_SHA}.png`;

const desk153 = path.resolve(process.argv[2] || '');
if (!process.argv[2]) {
  console.error('uso: node scripts/provar-adocao-pacote-153.mjs <pasta desk da 1.5.3>');
  process.exit(2);
}
const rels153 = [
  'package.json', 'config.cjs', 'config-write.cjs', 'desk-state-sanitize.cjs',
  'src/study-data/adopt-package.cjs', 'src/study-data/packages.cjs', 'src/i18n.mjs', 'src/locales/pt-BR.json',
];
for (const rel of rels153) {
  if (!fs.existsSync(path.join(desk153, rel))) {
    console.error(`provar-adocao-pacote-153: não encontrei ${rel} em ${desk153}`);
    process.exit(2);
  }
}
const require153 = createRequire(path.join(desk153, 'package.json'));
const packages153 = require153('./src/study-data/packages.cjs');
const {adoptPackage} = require153('./src/study-data/adopt-package.cjs');
const config153 = require153('./config.cjs');
const {writeConfigPreservingExtras} = require153('./config-write.cjs');
const {sanitizeCourseState} = require153('./desk-state-sanitize.cjs');
const i18n153 = await import(pathToFileURL(path.join(desk153, 'src/i18n.mjs')).href);
const locale153 = JSON.parse(fs.readFileSync(path.join(desk153, 'src/locales/pt-BR.json'), 'utf8'));
const i153 = i18n153.createI18n({catalogs: {'pt-BR': locale153}, language: 'pt-BR'});
const textoErro = (/** @type {unknown} */ erro) => {
  const msg = erro instanceof Error ? erro.message : String(erro);
  return msg.startsWith('\uE000') ? i153.text(msg) : msg;
};

function escrever(/** @type {string} */ base, /** @type {string} */ rel, /** @type {unknown} */ conteudo) {
  const alvo = path.join(base, rel);
  fs.mkdirSync(path.dirname(alvo), {recursive: true});
  fs.writeFileSync(alvo, typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo));
  return alvo;
}

function json(/** @type {string} */ arquivo) {
  return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
}

/* ---------- pacote sintético (fonte + buffer real da 1.5.3) ---------- */

const baseGeral = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-prova-adocao-'));
const fonte = path.join(baseGeral, 'fonte');
const matsFonte = path.join(fonte, 'materiais');
const learnFonte = path.join(fonte, 'aprendizado');
const runtimeFonte = path.join(fonte, 'runtime');
fs.mkdirSync(matsFonte, {recursive: true});
fs.mkdirSync(learnFonte, {recursive: true});
fs.mkdirSync(path.join(runtimeFonte, 'conversations'), {recursive: true});
const aulaFonte = escrever(matsFonte, 'aula.pdf', '%PDF-1.4 sintetico');
const xoppFonte = escrever(learnFonte, 'estudo.xopp', 'xopp-sintetico');
escrever(learnFonte, '_state.md', '# estado sintético\n');
escrever(runtimeFonte, 'review.json', {[ORIGEM]: [{question: 'Derive x² sintético', attempt: '2x', difficulty: 'media', ref: {name: 'aula.pdf', page: 2, path: aulaFonte}}]});
escrever(runtimeFonte, 'bookmarks.json', {[ORIGEM]: [{name: 'Limites', path: aulaFonte, page: 3}]});
escrever(runtimeFonte, 'resume.json', {[ORIGEM]: {stopped: 'parei aqui', next: 'seguir a lista', exercise: 'lista 1 · 2', xopp: xoppFonte, pages: [{path: aulaFonte, page: 2}]}});
escrever(runtimeFonte, 'pdf-notes.json', {[ORIGEM]: [{id: 'n-origem', kind: 'nota', quote: 'trecho', note: 'observação', ref: {name: 'aula.pdf', rel: 'aula.pdf', path: aulaFonte, page: 1}, createdAt: RELOGIO, updatedAt: RELOGIO}]});
escrever(path.join(runtimeFonte, 'conversations'), `claude-${CLAUDE_ID}.json`, {
  schemaVersion: 1, engine: 'claude', id: CLAUDE_ID,
  nativeSessionId: '33333333-3333-4333-8333-333333333333', nativeEstablished: true,
  courseId: ORIGEM, started: RELOGIO, preview: 'Conversa Claude sintética',
  messages: [
    {role: 'user', content: [
      {type: 'text', text: 'oi'},
      {type: 'image', data: IMAGEM_BASE64, mimeType: 'image/png', source: 'recorte sintetico'},
    ]},
    {role: 'assistant', content: [{type: 'text', text: 'olá'}]},
  ],
});
escrever(path.join(runtimeFonte, 'conversations'), `opencode-${OPENCODE_ID}.json`, {
  schemaVersion: 1, engine: 'opencode', id: OPENCODE_ID,
  nativeSessionId: 'ses_sintetico1', nativeEstablished: true,
  courseId: ORIGEM, started: RELOGIO, preview: 'Conversa OpenCode sintética',
  messages: [{role: 'user', content: [{type: 'text', text: 'oi opencode'}]}],
});
const pacote = packages153.buildPackage({
  runtime: runtimeFonte, course: {id: ORIGEM, name: 'Origem'},
  materialsDir: matsFonte, learningDir: learnFonte,
  include: {review: true, bookmarks: true, resume: true, annotations: true, conversations: true},
  now: new Date(RELOGIO),
});

/** @param {string} base */
function importarPacote(base) {
  const destino = path.join(base, 'importado', 'Importada');
  fs.mkdirSync(path.dirname(destino), {recursive: true});
  return packages153.importPackage({buffer: pacote.buffer, destination: {dir: destino, name: 'Importada'}, courseId: CURSO});
}

/* ---------- lados: 1.5.3 (raiz do runtime) e porte (layout atual) ---------- */

function configInicialNormalizada(/** @type {any} */ extra = {}) {
  return config153.normalize({
    vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: extra.courses || [], hiddenCourses: [], desk: {},
  });
}

function prepararLados(/** @type {string} */ base, /** @type {{lojas?: Record<string, unknown>, config?: any, conversas?: Record<string, unknown>}} */ opcoes = {}) {
  const rt153 = path.join(base, 'rt153');
  const rtPort = path.join(base, 'casca');
  fs.mkdirSync(rt153, {recursive: true});
  fs.mkdirSync(rtPort, {recursive: true});
  for (const [nome, valor] of Object.entries(opcoes.lojas || {})) {
    escrever(rt153, nome, valor);
    const alvoPort = caminhoLojaLocalAdocao(rtPort, nome);
    fs.mkdirSync(path.dirname(alvoPort), {recursive: true});
    fs.writeFileSync(alvoPort, typeof valor === 'string' ? valor : JSON.stringify(valor));
  }
  for (const [nome, descritor] of Object.entries(opcoes.conversas || {})) {
    escrever(rt153, path.join('conversations', nome), JSON.stringify(descritor));
    escrever(rtPort, path.join('conversations', nome), JSON.stringify(descritor));
  }
  const config = opcoes.configBruto || configInicialNormalizada(opcoes.config || {});
  escrever(rt153, 'config.json', JSON.stringify(config, null, 2) + '\n');
  escrever(rtPort, 'config.json', JSON.stringify(config, null, 2) + '\n');
  escrever(rtPort, 'estado.json', JSON.stringify({courseId: '', activeCourseId: '', session: '', courseStates: {}, pdfs: []}));
  return {rt153, rtPort};
}

function retrato(/** @type {string} */ raiz) {
  /** @type {Record<string, string>} */
  const mapa = {};
  const andar = (/** @type {string} */ atual) => {
    if (!fs.existsSync(atual)) return;
    for (const entrada of fs.readdirSync(atual, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const cheio = path.join(atual, entrada.name);
      const rel = path.relative(raiz, cheio).split(path.sep).join('/');
      if (entrada.isSymbolicLink()) mapa[rel] = `link:${fs.readlinkSync(cheio)}`;
      else if (entrada.isDirectory()) andar(cheio);
      else {
        const bytes = fs.readFileSync(cheio);
        mapa[rel] = `${bytes.length}:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
      }
    }
  };
  andar(raiz);
  return mapa;
}

function semAnexos(/** @type {Record<string, string>} */ mapa) {
  return Object.fromEntries(Object.entries(mapa).filter(([rel]) => !rel.startsWith('conversations/attachments/')));
}

function anexosDe(/** @type {Record<string, string>} */ mapa) {
  return Object.fromEntries(Object.entries(mapa).filter(([rel]) => rel.startsWith('conversations/attachments/')));
}

/** Mapa normalizado dos anexos externalizados: `<engine>-<uuid>/<sha256>.<ext>` → tamanho:sha256. */
function retratoAnexos(/** @type {string} */ raiz) {
  /** @type {Record<string, string>} */
  const mapa = {};
  const pasta = path.join(raiz, 'conversations', 'attachments');
  if (!fs.existsSync(pasta)) return mapa;
  const normalizarId = (/** @type {string} */ nome) => nome.replace(new RegExp(`^(claude|opencode)-${UUID_JSON}$`), '$1-<uuid>');
  for (const entrada of fs.readdirSync(pasta, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entrada.isDirectory() || entrada.isSymbolicLink()) continue;
    const dir = path.join(pasta, entrada.name);
    for (const arquivo of fs.readdirSync(dir).sort()) {
      const bytes = fs.readFileSync(path.join(dir, arquivo));
      mapa[`${normalizarId(entrada.name)}/${arquivo}`] = `${bytes.length}:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
    }
  }
  return mapa;
}

function rodar153(/** @type {{rt153: string, resultado: any, falharConfig?: boolean}} */ {rt153, resultado, falharConfig = false}) {
  const configFile = path.join(rt153, 'config.json');
  const configAtual = json(configFile);
  const resultadoComCurso = {...resultado, course: {id: resultado.courseId, name: 'Importada', path: resultado.materialsDir}};
  const cursosVivos = (Array.isArray(configAtual.courses) ? configAtual.courses : [])
    .filter((/** @type {any} */ curso) => curso?.path && fs.existsSync(curso.path))
    .map((/** @type {any} */ curso) => ({id: curso.id, path: curso.path}));
  try {
    /* `main.cjs:281` (a checagem mora no closure do main, não no adoptPackage). */
    if (cursosVivos.some((/** @type {any} */ curso) => curso.id === resultado.courseId)) {
      throw Error(i18n153.message('err.course.importExists'));
    }
    const next = config153.normalize({...configAtual, courses: [...(configAtual.courses || []), resultadoComCurso.course]});
    const adotado = adoptPackage({
      runtime: rt153,
      result: resultadoComCurso,
      writeConfiguration: () => {
        if (falharConfig) throw Error(ERRO_CONFIG);
        writeConfigPreservingExtras(configFile, next);
      },
    });
    /* `main.cjs:284`: courseStates[result.courseId] = sanitizeCourseState({sessions, session}). */
    const estadoCurso = sanitizeCourseState({sessions: adotado.sessions, session: adotado.sessions[0]?.path || ''});
    return {ok: true, estadoCurso, config: json(configFile)};
  } catch (erro) {
    return {ok: false, erro, texto: textoErro(erro)};
  }
}

async function montarPort(/** @type {{base: string, rtPort: string, resultado: any, sufixo: string}} */ {base, rtPort, resultado, sufixo}) {
  const arquivo = path.join(base, `pacote-${sufixo}.mesa-materia`);
  fs.writeFileSync(arquivo, pacote.buffer);
  const pasta = path.join(base, 'pasta-escolhida');
  fs.mkdirSync(pasta, {recursive: true});
  const extras = {
    casca_escolher: (/** @type {any} */ args) => {
      if (args?.tipo === 'mesa-materia') return {caminho: arquivo};
      if (args?.tipo === 'pasta-criar' || args?.tipo === 'pasta') return {caminho: pasta};
      return null;
    },
    casca_pacote_preparar: () => ({
      destination: {dir: resultado.destination, name: 'Importada', renamed: false},
      counts: {
        files: resultado.files, bytes: 10, materials: 1, learning: 2,
        conversations: Array.isArray(resultado.record?.conversations) ? resultado.record.conversations.length : 0, stores: 4,
      },
      conversations: [], courseId: resultado.courseId,
    }),
    casca_pacote_importar: () => ({...resultado, importId: IMPORT_ID_PROVA}),
    casca_copia_config_ler: () => ({}), casca_copia_listar: () => [], casca_copia_status_ler: () => ({}),
    casca_copia_atividade: () => 0,
  };
  const fake = criarFakeInvokeAdocaoNode({dirCasca: rtPort, extras});
  const {desk} = await subirShimAdocaoNode({sufixo, invoke: fake.invoke});
  await desk.init();
  await desk.backupPickFolder();
  await desk.sharePickFile();
  return {desk, fake, arquivo, pasta};
}

async function executarPort(/** @type {any} */ montado, /** @type {{rtPort: string, falharConfig?: boolean}} */ {rtPort, falharConfig = false}) {
  if (falharConfig) montado.fake.controle.falharConfigGravar = true;
  try {
    const importado = await montado.desk.shareImportCourse({file: montado.arquivo, directory: montado.pasta});
    const estado = json(path.join(rtPort, 'estado.json'));
    return {ok: true, importado, estadoCurso: estado.courseStates?.[CURSO], config: json(path.join(rtPort, 'config.json'))};
  } catch (erro) {
    return {ok: false, erro, texto: erro instanceof Error ? erro.message : String(erro)};
  }
}

/* ---------- comparações ---------- */

function compararLojas(/** @type {string} */ rt153, /** @type {string} */ rtPort) {
  for (const nome of LOJAS_ADOCAO) {
    const a = fs.readFileSync(path.join(rt153, nome));
    const b = fs.readFileSync(caminhoLojaLocalAdocao(rtPort, nome));
    assert.deepEqual(JSON.parse(b.toString('utf8')), JSON.parse(a.toString('utf8')), `loja ${nome}: dados diferentes`);
    assert.equal(b.toString('utf8'), a.toString('utf8'), `loja ${nome}: bytes diferentes`);
  }
}

function descritoresNormalizados(/** @type {string} */ dir) {
  const pasta = path.join(dir, 'conversations');
  if (!fs.existsSync(pasta)) return [];
  const lista = fs.readdirSync(pasta).filter((nome) => nome.endsWith('.json')).map((nome) => {
    const d = json(path.join(pasta, nome));
    const copia = {...d};
    if (typeof copia.id === 'string') copia.id = '<id>';
    if (typeof copia.nativeSessionId === 'string') copia.nativeSessionId = '<native>';
    if (typeof copia.started === 'number') copia.started = '<ms>';
    return {
      arquivo: nome.replace(new RegExp(`-${UUID_JSON}\\.json$`), '-<uuid>.json'),
      engine: d.engine,
      descritor: copia,
    };
  });
  return lista.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function normalizarEstadoCurso(/** @type {any} */ estadoCurso, /** @type {string} */ runtimeDir) {
  const copia = JSON.parse(JSON.stringify(estadoCurso));
  const limpar = (/** @type {unknown} */ caminho) => {
    if (typeof caminho !== 'string' || !caminho) return caminho;
    const rel = caminho.startsWith(runtimeDir) ? caminho.slice(runtimeDir.length).split(path.sep).join('/') : caminho;
    return rel.replace(new RegExp(`(claude|opencode)-${UUID_JSON}\\.json`, 'g'), '$1-<uuid>.json');
  };
  copia.session = limpar(copia.session);
  copia.sessions = (Array.isArray(copia.sessions) ? copia.sessions : []).map((/** @type {any} */ s) => ({
    ...s,
    path: limpar(s.path),
    started: typeof s.started === 'number' ? '<ms>' : s.started,
  }));
  return copia;
}

/* ---------- casos ---------- */

const casos = [];
async function caso(/** @type {string} */ nome, /** @type {(base: string) => Promise<string>} */ fn) {
  const base = fs.mkdtempSync(path.join(baseGeral, `${nome.replace(/[^a-z0-9-]+/gi, '-')}-`));
  try {
    const detalhe = await fn(base);
    console.log(`ok   ${nome} — ${detalhe}`);
    casos.push({nome, ok: true});
  } catch (erro) {
    console.error(`FALHA ${nome}: ${/** @type {any} */ (erro)?.stack || erro}`);
    casos.push({nome, ok: false});
    process.exitCode = 1;
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
}

const LOJAS_OUTRAS = {
  'review.json': {outra: [{question: 'antiga'}]},
  'bookmarks.json': {outra: [{name: 'velho.pdf', path: '/x/velho.pdf', page: 1}]},
  'resume.json': {outra: {stopped: 'ontem', next: 'depois', exercise: '', xopp: '', pages: []}},
  'pdf-notes.json': {outra: [{id: 'n-outra', kind: 'nota', quote: 'q', note: 'n', ref: {name: 'v.pdf', rel: 'v.pdf', path: '/v.pdf', page: 1}, createdAt: 1, updatedAt: 1}]},
};
const CONVERSA_EXISTENTE = {
  schemaVersion: 1, engine: 'opencode', id: EXISTENTE_ID, nativeSessionId: null, nativeEstablished: false,
  courseId: 'outra', started: 1, preview: 'já estava aqui', messages: [],
};

await caso('sucesso', async (base) => {
  const resultado = importarPacote(base);
  /* Mensagem crua (content string) no descritor importado: os dois lados têm
     de normalizar igual antes de gravar a transcrição adotada. */
  const entradaClaude = resultado.record.conversations.find((/** @type {any} */ e) => e.engine === 'claude');
  const arquivoClaude = path.join(resultado.destination, entradaClaude.file);
  const registro = json(arquivoClaude);
  registro.messages = [
    {role: 'user', content: 'oi cru'},
    {role: 'user', content: [
      {type: 'text', text: 'ver imagem'},
      {type: 'image', data: IMAGEM_BASE64, mimeType: 'image/png', source: 'recorte sintetico'},
    ]},
    {role: 'assistant', content: [{type: 'text', text: 'resposta'}]},
  ];
  fs.writeFileSync(arquivoClaude, JSON.stringify(registro, null, 2) + '\n');
  const {rt153, rtPort} = prepararLados(base, {});
  const r153 = rodar153({rt153, resultado});
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-sucesso'});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, true, `1.5.3 falhou: ${r153.texto}`);
  assert.equal(rPort.ok, true, `porte falhou: ${rPort.texto}`);
  compararLojas(rt153, rtPort);
  assert.deepEqual(descritoresNormalizados(rtPort), descritoresNormalizados(rt153), 'descritores de conversa diferentes');
  assert.equal(descritoresNormalizados(rt153).length, 2, 'claude e opencode adotados');
  const anexos153 = retratoAnexos(rt153);
  const anexosPort = retratoAnexos(rtPort);
  assert.deepEqual(anexosPort, anexos153, 'anexos externalizados diferentes (arquivos/paths)');
  assert.ok(Object.prototype.hasOwnProperty.call(anexos153, `claude-<uuid>/${IMAGEM_ANEXO}`), 'anexo por sha256 + .png no claude adotado');
  const claudePort = descritoresNormalizados(rtPort).find((/** @type {any} */ d) => d.engine === 'claude');
  const claude153 = descritoresNormalizados(rt153).find((/** @type {any} */ d) => d.engine === 'claude');
  const parteImagemPort = claudePort.descritor.messages.flatMap((/** @type {any} */ m) => m.content).find((/** @type {any} */ p) => p.type === 'image');
  const parteImagem153 = claude153.descritor.messages.flatMap((/** @type {any} */ m) => m.content).find((/** @type {any} */ p) => p.type === 'image');
  assert.deepEqual(parteImagemPort, {
    type: 'image', attachment: IMAGEM_ANEXO, mimeType: 'image/png', source: 'recorte sintetico', bytes: IMAGEM_BYTES.length,
  }, 'a mensagem guarda a referência do anexo, sem data inline');
  assert.deepEqual(parteImagemPort, parteImagem153, 'referência de anexo igual à 1.5.3');
  const arquivoClaudePort = fs.readdirSync(path.join(rtPort, 'conversations')).find((nome) => /^claude-.*\.json$/.test(nome));
  const idClaudePort = String(arquivoClaudePort).slice(0, -'.json'.length);
  assert.equal(
    fs.readFileSync(path.join(rtPort, 'conversations', 'attachments', idClaudePort, IMAGEM_ANEXO)).equals(IMAGEM_BYTES),
    true,
    'arquivo no caminho conversations/attachments/claude-<uuid>/<sha256>.png com os bytes da imagem',
  );
  assert.deepEqual(rPort.config, r153.config, 'config.json diferente');
  assert.ok(r153.config.courses.some((/** @type {any} */ c) => c.id === CURSO && c.name === 'Importada' && c.path === resultado.materialsDir));
  assert.deepEqual(normalizarEstadoCurso(rPort.estadoCurso, rtPort), normalizarEstadoCurso(r153.estadoCurso, rt153), 'courseStates[novo] diferente');
  assert.equal(r153.estadoCurso.sessions.length, 2);
  assert.equal(r153.estadoCurso.session, r153.estadoCurso.sessions[0].path);
  const resume = json(caminhoLojaLocalAdocao(rtPort, 'resume.json'));
  assert.equal(resume[CURSO].xopp, path.join(resultado.learningDir, 'estudo.xopp'), 'xopp dentro da raiz importada preservado');
  assert.ok(Array.isArray(rPort.importado.data?.visibleCourses) && rPort.importado.data.visibleCourses.some((/** @type {any} */ c) => c.id === CURSO));
  return '4 lojas + 2 conversas + config + courseStates iguais; xopp interno preservado';
});

await caso('store-ja-com-outras-materias', async (base) => {
  const resultado = importarPacote(base);
  const {rt153, rtPort} = prepararLados(base, {lojas: LOJAS_OUTRAS, conversas: {[`opencode-${EXISTENTE_ID}.json`]: CONVERSA_EXISTENTE}});
  const r153 = rodar153({rt153, resultado});
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-outras'});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, true, `1.5.3 falhou: ${r153.texto}`);
  assert.equal(rPort.ok, true, `porte falhou: ${rPort.texto}`);
  compararLojas(rt153, rtPort);
  for (const nome of ['review.json', 'bookmarks.json', 'resume.json', 'pdf-notes.json']) {
    const texto = fs.readFileSync(caminhoLojaLocalAdocao(rtPort, nome), 'utf8');
    assert.ok(texto.includes('"outra"') && texto.includes(`"${CURSO}"`), `${nome} devia preservar a outra matéria e somar a nova`);
  }
  assert.equal(descritoresNormalizados(rt153).length, 3, 'existente preservada + claude + opencode novas');
  assert.deepEqual(descritoresNormalizados(rtPort), descritoresNormalizados(rt153));
  assert.deepEqual(retratoAnexos(rtPort), retratoAnexos(rt153), 'anexos do claude adotado iguais');
  return 'outra matéria preservada nas 4 lojas e conversa existente intacta';
});

await caso('resume-xopp-fora-das-raizes', async (base) => {
  const resultado = importarPacote(base);
  const fora = escrever(base, 'fora/xopp.xopp', 'xopp externo');
  const arquivoResume = path.join(resultado.destination, 'mesa', 'resume.json');
  const registro = json(arquivoResume);
  assert.equal(registro.xopp, path.join(resultado.learningDir, 'estudo.xopp'), 'import remapeia xopp interno');
  registro.xopp = fora;
  fs.writeFileSync(arquivoResume, JSON.stringify(registro, null, 2) + '\n');
  const {rt153, rtPort} = prepararLados(base, {});
  const r153 = rodar153({rt153, resultado});
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-xopp'});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, true, `1.5.3 falhou: ${r153.texto}`);
  assert.equal(rPort.ok, true, `porte falhou: ${rPort.texto}`);
  compararLojas(rt153, rtPort);
  const a = json(path.join(rt153, 'resume.json'))[CURSO];
  const b = json(caminhoLojaLocalAdocao(rtPort, 'resume.json'))[CURSO];
  assert.equal(a.xopp, '', '1.5.3 apaga xopp externo');
  assert.equal(b.xopp, '', 'porte apaga xopp externo');
  return 'xopp externo vira "" nos dois lados (antes existia no destino)';
});

await caso('link-simbolico', async (base) => {
  const resultado = importarPacote(base);
  const alvo = escrever(base, 'alvo.json', {outra: []});
  const {rt153, rtPort} = prepararLados(base, {});
  const link153 = path.join(rt153, 'review.json');
  const linkPort = caminhoLojaLocalAdocao(rtPort, 'review.json');
  fs.mkdirSync(path.dirname(linkPort), {recursive: true});
  try {
    fs.symlinkSync(alvo, link153, 'file');
    fs.symlinkSync(alvo, linkPort, 'file');
  } catch (erro) {
    throw Error(`symlink indisponível para a prova: ${erro}`);
  }
  const antes153 = retrato(rt153);
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-link'});
  const antesPort = retrato(rtPort);
  const r153 = rodar153({rt153, resultado});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, false, '1.5.3 devia recusar link simbólico');
  assert.equal(rPort.ok, false, 'porte devia recusar link simbólico');
  assert.equal(r153.texto, 'Dados locais review.json são um link simbólico; importação não aplicada.');
  assert.equal(rPort.texto, r153.texto, 'mensagem do link simbólico diferente');
  assert.deepEqual(retrato(rt153), antes153, '1.5.3 tocou no runtime');
  assert.deepEqual(retrato(rtPort), antesPort, 'porte tocou no runtime');
  assert.deepEqual(json(alvo), {outra: []}, 'alvo do link não pode ser tocado');
  return `mensagem igual: ${rPort.texto}`;
});

await caso('json-invalido', async (base) => {
  const cenarios = [];
  const subA = path.join(base, 'a');
  const rA = importarPacote(subA);
  const ladosA = prepararLados(subA, {lojas: {'review.json': '{quebrado'}});
  const antesA153 = retrato(ladosA.rt153);
  const mA = await montarPort({base: subA, rtPort: ladosA.rtPort, resultado: rA, sufixo: 'prova-json-a'});
  const antesAPort = retrato(ladosA.rtPort);
  const a153 = rodar153({rt153: ladosA.rt153, resultado: rA});
  const aPort = await executarPort(mA, {rtPort: ladosA.rtPort});
  assert.equal(a153.ok, false); assert.equal(aPort.ok, false);
  assert.equal(a153.texto, 'Dados locais review.json ilegíveis: o arquivo não é JSON. Importação não aplicada.');
  assert.equal(aPort.texto, a153.texto);
  assert.deepEqual(retrato(ladosA.rt153), antesA153);
  assert.deepEqual(retrato(ladosA.rtPort), antesAPort);
  cenarios.push('ilegível');

  const subB = path.join(base, 'b');
  const rB = importarPacote(subB);
  const ladosB = prepararLados(subB, {lojas: {'bookmarks.json': [1, 2]}});
  const antesB153 = retrato(ladosB.rt153);
  const mB = await montarPort({base: subB, rtPort: ladosB.rtPort, resultado: rB, sufixo: 'prova-json-b'});
  const antesBPort = retrato(ladosB.rtPort);
  const b153 = rodar153({rt153: ladosB.rt153, resultado: rB});
  const bPort = await executarPort(mB, {rtPort: ladosB.rtPort});
  assert.equal(b153.ok, false); assert.equal(bPort.ok, false);
  assert.equal(b153.texto, 'Dados locais bookmarks.json inválidos: recebido array(2); esperado object. Importação não aplicada.');
  assert.equal(bPort.texto, b153.texto);
  assert.deepEqual(retrato(ladosB.rt153), antesB153, '1.5.3 não reverteu review escrito antes');
  assert.deepEqual(retrato(ladosB.rtPort), antesBPort, 'porte não reverteu review escrito antes');
  cenarios.push('objeto inválido');
  return `mensagens iguais (${cenarios.join(', ')}) e rollback do já escrito`;
});

await caso('conversa-fora-da-pasta', async (base) => {
  const resultado = importarPacote(base);
  const forjado = {
    ...resultado,
    record: {
      ...resultado.record,
      conversations: [
        ...resultado.record.conversations,
        {engine: 'claude', file: '../fora.json', originalName: 'fora.json'},
      ],
    },
  };
  const {rt153, rtPort} = prepararLados(base, {});
  const antes153 = retrato(rt153);
  const montado = await montarPort({base, rtPort, resultado: forjado, sufixo: 'prova-fora'});
  const antesPort = retrato(rtPort);
  const r153 = rodar153({rt153, resultado: forjado});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, false, '1.5.3 devia recusar conversa fora');
  assert.equal(rPort.ok, false, 'porte devia recusar conversa fora');
  assert.equal(r153.texto, 'Sessão importada fora da pasta do pacote: recebido "../fora.json"; esperado um arquivo dentro de conversations/.');
  assert.equal(rPort.texto, r153.texto);
  const depois153 = retrato(rt153);
  assert.deepEqual(semAnexos(depois153), antes153, '1.5.3 desfez lojas e descritores criados antes da entrada inválida');
  const anexosCriados153 = anexosDe(depois153);
  assert.ok(
    Object.keys(anexosCriados153).some((rel) => new RegExp(`^conversations/attachments/claude-${UUID_JSON}/${IMAGEM_ANEXO.replace('.', '\\.')}$`).test(rel)),
    '1.5.3 só apaga os descritores no rollback: os anexos criados ficam órfãos',
  );
  assert.deepEqual(retrato(rtPort), antesPort, 'porte desfaz tudo, inclusive os anexos criados (rollback coerente)');
  return `mensagem igual e tudo revertido no porte (0 lojas, 0 conversas, 0 anexos); 1.5.3 deixa anexo órfão`;
});

await caso('falha-ao-gravar-config', async (base) => {
  const resultado = importarPacote(base);
  const {rt153, rtPort} = prepararLados(base, {lojas: LOJAS_OUTRAS, conversas: {[`opencode-${EXISTENTE_ID}.json`]: CONVERSA_EXISTENTE}});
  const antes153 = retrato(rt153);
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-falha'});
  const antesPort = retrato(rtPort);
  const r153 = rodar153({rt153, resultado, falharConfig: true});
  const rPort = await executarPort(montado, {rtPort, falharConfig: true});
  assert.equal(r153.ok, false, '1.5.3 devia falhar na config');
  assert.equal(rPort.ok, false, 'porte devia falhar na config');
  assert.equal(r153.texto, ERRO_CONFIG);
  assert.equal(rPort.texto, ERRO_CONFIG);
  const depois153 = retrato(rt153);
  assert.deepEqual(semAnexos(depois153), antes153, '1.5.3 devolveu lojas, descritores e config aos bytes de antes');
  assert.ok(
    Object.keys(anexosDe(depois153)).some((rel) => new RegExp(`^conversations/attachments/claude-${UUID_JSON}/${IMAGEM_ANEXO.replace('.', '\\.')}$`).test(rel)),
    '1.5.3 deixa os anexos criados antes da falha da config (só remove os descritores)',
  );
  assert.deepEqual(retrato(rtPort), antesPort, 'porte devolveu tudo aos bytes de antes, inclusive os anexos');
  assert.ok(montado.fake.controle.chamadas.includes('casca_adocao_desfazer'), 'porte devia chamar o rollback do host');
  return 'erro igual; bytes de antes preservados nos dois lados (lojas, conversa criada apagada, config, estado); 1.5.3 deixa anexo órfão, porte limpa';
});

await caso('id-repetido', async (base) => {
  const resultado = importarPacote(base);
  const existente = path.join(base, 'materia-existente');
  fs.mkdirSync(existente, {recursive: true});
  const {rt153, rtPort} = prepararLados(base, {config: {courses: [{id: CURSO, name: 'Existente', path: existente}]}});
  const antes153 = retrato(rt153);
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-repetido'});
  const antesPort = retrato(rtPort);
  const r153 = rodar153({rt153, resultado});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, false, '1.5.3 devia recusar id repetido');
  assert.equal(rPort.ok, false, 'porte devia recusar id repetido');
  assert.equal(r153.texto, 'A matéria importada já existe.');
  assert.equal(rPort.texto, r153.texto);
  assert.deepEqual(retrato(rt153), antes153);
  assert.deepEqual(retrato(rtPort), antesPort);
  assert.equal(montado.fake.controle.chamadas.some((/** @type {string} */ c) => c.startsWith('casca_adocao_')), false, 'nenhuma escrita de adoção antes do id repetido');
  return 'erro igual antes de qualquer leitura/escrita da adoção';
});

await caso('extras-crus-config', async (base) => {
  const resultado = importarPacote(base);
  const existente = path.join(base, 'materia-existente');
  fs.mkdirSync(existente, {recursive: true});
  const baseConfig = configInicialNormalizada({});
  const configBruto = {
    ...baseConfig,
    futuroTop: {versao: 7, chaves: ['a', 'b']},
    courses: [{id: 'materia-existente', name: 'Existente', path: existente, futureCourseExtra: {porId: true}}],
    desk: {
      ...baseConfig.desk,
      futureDeskExtra: 'mantido no desk',
      panels: [
        {...baseConfig.desk.panels[0], futurePanelExtra: {indice: 0}},
        {...baseConfig.desk.panels[1], futurePanelExtra: 1},
      ],
    },
  };
  const {rt153, rtPort} = prepararLados(base, {configBruto});
  const r153 = rodar153({rt153, resultado});
  const montado = await montarPort({base, rtPort, resultado, sufixo: 'prova-extras'});
  const rPort = await executarPort(montado, {rtPort});
  assert.equal(r153.ok, true, `1.5.3 falhou: ${r153.texto}`);
  assert.equal(rPort.ok, true, `porte falhou: ${rPort.texto}`);
  assert.deepEqual(rPort.config, r153.config, 'config.json com extras crus diferente da 1.5.3');
  assert.deepEqual(rPort.config.futuroTop, configBruto.futuroTop, 'extra top-level preservado');
  assert.equal(rPort.config.desk.futureDeskExtra, 'mantido no desk', 'extra de desk preservado');
  assert.deepEqual(rPort.config.desk.panels[0].futurePanelExtra, {indice: 0}, 'extra de desk.panels[0] preservado');
  assert.equal(rPort.config.desk.panels[1].futurePanelExtra, 1, 'extra de desk.panels[1] preservado');
  const existentePort = rPort.config.courses.find((/** @type {any} */ curso) => curso.id === 'materia-existente');
  assert.deepEqual(existentePort.futureCourseExtra, {porId: true}, 'extra de courses[i] preservado por id');
  assert.ok(rPort.config.courses.some((/** @type {any} */ curso) => curso.id === CURSO), 'matéria nova continua entrando');
  return 'topo, desk, desk.panels[i] e courses[i] por id preservados nos dois lados';
});

/* ---------- resumo e limpeza ---------- */

fs.rmSync(baseGeral, {recursive: true, force: true});
const falhas = casos.filter((c) => !c.ok);
if (falhas.length) {
  console.error(`provar-adocao-pacote-153: ${falhas.length} caso(s) com divergência: ${falhas.map((c) => c.nome).join(', ')}`);
  process.exit(1);
}
console.log(`provar-adocao-pacote-153: ${casos.length} caso(s) ok contra a 1.5.3 real (${path.basename(desk153)})`);
