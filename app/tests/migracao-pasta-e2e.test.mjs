// @ts-check
/* Ponta a ponta da migração para a pasta própria com o binário de
   verdade: semente sintética da 1.5.3 sob HOME temporário (sem
   SUMMA_NATIVO_CASCA_DIR), 1ª abertura copia para `Summa Nativo`,
   os shims reais do porte leem revisão/notas/livros da cópia, a
   origem fica igual por SHA-256/tamanho/data/permissão/link e a 2ª
   abertura não recopia. No CI roda depois do build nos 3 sistemas
   (E2E_MIGRACAO_EXIGIR=1); local sem binário construído, pula
   declarando o motivo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';
import {caminhosDeDadosReais} from '../scripts/encerrar-captura.mjs';
import {ambienteIsolado, criarBaseIsolada, lancarAppIsolado} from '../scripts/isolamento-captura.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_TAURI = path.join(AQUI, '..');
const ID_LIVRO = 'a'.repeat(64);
const EXE = process.platform === 'win32' ? '.exe' : '';

/** Binário construído pelo build de release/debug nos caminhos usuais. */
function acharBinario() {
  if (process.env.SUMMA_NATIVO_BINARIO_E2E) return process.env.SUMMA_NATIVO_BINARIO_E2E;
  const nome = `summa-nativo-tauri${EXE}`;
  const candidatos = [
    path.join(RAIZ_TAURI, 'src-tauri/target/release', nome),
    path.join(RAIZ_TAURI, 'src-tauri/target/release/bundle/macos/Summa.app/Contents/MacOS', nome),
    path.join(RAIZ_TAURI, 'src-tauri/target/debug', nome),
    path.join(RAIZ_TAURI, 'src-tauri/target/debug/bundle/macos/Summa.app/Contents/MacOS', nome),
  ];
  const extra = process.env.CARGO_TARGET_DIR;
  if (extra) {
    candidatos.push(path.join(extra, 'release', nome), path.join(extra, 'debug', nome));
  }
  return candidatos.find((c) => fs.existsSync(c)) ?? null;
}

/** @param {string} caminho @returns {string} */
function sha256Arquivo(caminho) {
  return crypto.createHash('sha256').update(fs.readFileSync(caminho)).digest('hex');
}

/**
 * Inventário SHA-256 de toda a árvore (links pelo alvo, sem seguir):
 * conteúdo, tamanho, data (segundos), permissão (fora do Windows) e alvo.
 * @param {string} raiz @returns {Record<string, string>}
 */
function inventarioSha256(raiz) {
  /** @type {Record<string, string>} */
  const mapa = {};
  /** @param {string} dir */
  const andar = (dir) => {
    for (const nome of fs.readdirSync(dir)) {
      const caminho = path.join(dir, nome);
      const rel = path.relative(raiz, caminho);
      const st = fs.lstatSync(caminho);
      if (st.isSymbolicLink()) mapa[rel] = `link:${fs.readlinkSync(caminho)}`;
      else if (st.isDirectory()) andar(caminho);
      else if (st.isFile()) {
        const mtime = Math.floor(st.mtimeMs / 1000);
        const modo = process.platform === 'win32' ? '' : `:${(st.mode & 0o777).toString(8)}`;
        mapa[rel] = `${sha256Arquivo(caminho)}:${st.size}:${mtime}${modo}`;
      }
    }
  };
  andar(raiz);
  return mapa;
}

/**
 * Semeia a 1.5.3 sintética sob a casa falsa; devolve os caminhos.
 * A base segue o MESMO ambiente do filho (`ambienteIsolado` com
 * `semCascaDir`): no Linux `XDG_CONFIG_HOME` e no Windows `APPDATA`
 * apontam para a base isolada, não para `homeIso/.config` ou
 * `homeIso/AppData/Roaming`.
 * @param {ReturnType<typeof criarBaseIsolada>} iso
 */
function semear153(iso) {
  const casaFalsa = iso.homeIso;
  const ambiente = ambienteIsolado(iso, {}, {semCascaDir: true});
  const opcoes = {
    casaReal: casaFalsa,
    plataforma: process.platform,
    appdata: process.platform === 'win32' ? ambiente.APPDATA : undefined,
    xdgConfig: process.platform === 'linux' ? ambiente.XDG_CONFIG_HOME : undefined,
  };
  const mesa = caminhosDeDadosReais(opcoes)
    .find((p) => p.endsWith(`Mesa de Estudos`));
  assert.ok(mesa, 'pasta Mesa de Estudos da casa falsa localizada');
  const runtime = path.join(mesa, 'runtime');
  /** @param {string} rel @param {unknown} conteudo */
  const gravar = (rel, conteudo) => {
    const alvo = path.join(runtime, rel);
    fs.mkdirSync(path.dirname(alvo), {recursive: true});
    fs.writeFileSync(alvo, typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo));
  };
  fs.mkdirSync(mesa, {recursive: true});
  fs.writeFileSync(path.join(mesa, 'config.json'), JSON.stringify({
    vaultPath: '',
    runtimePath: '',
    courses: [{id: 'calc-sintetico', name: 'Calculo Sintetico',
      path: path.join(runtime, 'learning/Courses/calc-sintetico')}],
  }));
  gravar('desk.json', {theme: 'dark', uiLanguage: 'pt-BR', courseId: 'calc-sintetico',
    bounds: {x: 80, y: 60, width: 1100, height: 700}});
  gravar('pdf-notes.json', {'calc-sintetico': [{
    id: 'nota-1', quote: 'Seja f continua.', note: 'Limite sintetico', kind: 'note',
    createdAt: 1734134400000, updatedAt: 1734134400000,
    ref: {name: 'aula1.pdf', page: 3, path: '', rel: 'aula1.pdf'}}]});
  gravar('review.json', {'calc-sintetico': [{
    question: 'Derivada de x^2', attempt: '2x', difficulty: 'medium',
    ref: {name: 'aula1.pdf', page: 3, path: ''}}]});
  gravar(`livros/${ID_LIVRO}/livro.pdf`, '%PDF-1.4\n%livro sintetico E2E\n');
  const blocos = [];
  for (let pagina = 1; pagina <= 12; pagina++) {
    blocos.push({pagina, passo: 1, tipo: 'texto', texto: `Paragrafo ${pagina}`, caixa: [56, 652, 480, 64]});
    blocos.push({pagina, passo: 2, tipo: 'texto', texto: `Segundo passo ${pagina}`, caixa: [56, 560, 480, 40]});
    if (pagina === 8) blocos.push({pagina, passo: 3, tipo: 'texto', texto: 'Terceiro passo da pagina 8', caixa: [56, 480, 480, 40]});
  }
  gravar(`livros/${ID_LIVRO}/indice.json`, {
    versao: ajudantes.VERSAO_INDICE, titulo: 'Livro Sintetico E2E', paginas: 12,
    capitulos: 1, origemSumario: 'titulos', operacoes: [], semTexto: [], paginasRespostas: [],
    secoes: [{titulo: 'Capitulo 1', pagina: 1, nivel: 1}],
    blocos,
  });
  gravar(`livros/${ID_LIVRO}/leitura.json`, {pagina: 8, leuAte: {pagina: 8, passo: 3},
    inverter: false, largura: false, zoom: 1, texto: false, ativa: true});
  gravar(`livros/${ID_LIVRO}/marcas.json`, {paginas: [{pagina: 5}],
    trechos: [{id: '11111111-1111-4111-8111-111111111111', pagina: 5, passo: 1,
      texto: 'Trecho sintetico', nota: 'Rever antes da prova'}]});
  gravar('free/livre-sintetico/workspace.json',
    {version: 1, id: 'livre-sintetico', title: 'Sessao livre sintetica'});
  gravar('learning/Courses/calc-sintetico/nota.md', '# Nota sintetica\n');
  gravar('learning/Courses/calc-sintetico/Cargo.lock', '# lock do aluno\n');
  // Executável com permissão e data antigas: a cópia precisa preservar.
  gravar('ferramenta/run.sh', '#!/bin/sh\necho sintetica\n');
  const executavel = path.join(runtime, 'ferramenta/run.sh');
  try { fs.chmodSync(executavel, 0o755); } catch { /* Windows: permissão POSIX não se aplica */ }
  const antiga = new Date(1_200_000_000_000);
  fs.utimesSync(executavel, antiga, antiga);
  gravar('opencode/9.9/bin/opencode', 'nao copiar\n');
  gravar('update.lock', 'trava do app\n');
  fs.mkdirSync(path.join(runtime, 'electron/perfil'), {recursive: true});
  fs.writeFileSync(path.join(runtime, 'electron/perfil/x.log'), 'nao copiar\n');
  // Link de matéria para fora do runtime (best-effort no Windows).
  const fontes = path.join(casaFalsa, 'fontes-externas');
  fs.mkdirSync(fontes, {recursive: true});
  try {
    fs.symlinkSync(fontes, path.join(runtime, 'learning/Courses/calc-sintetico/Sources'),
      process.platform === 'win32' ? 'junction' : 'dir');
  } catch { /* sem permissão de link nesta máquina: o resto da prova vale */ }
  const destino = caminhosDeDadosReais(opcoes)
    .find((p) => p.endsWith('Summa Nativo'));
  assert.ok(destino, 'pasta Summa Nativo da casa falsa localizada');
  return {mesa, runtime, destino};
}

/**
 * Invoke em disco real sobre a cópia migrada (mesmo contrato do Rust).
 * @param {string} dir
 */
function criarInvokeDisco(dir) {
  return async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') {
      try { return await fs.promises.readFile(path.join(dir, 'estudo', args.nome), 'utf8'); }
      catch { return null; }
    }
    if (comando === 'casca_estudo_gravar') {
      const alvo = path.join(dir, 'estudo', args.nome);
      await fs.promises.mkdir(path.dirname(alvo), {recursive: true});
      await fs.promises.writeFile(alvo, args.texto, 'utf8');
      return null;
    }
    if (comando === 'casca_livros_listar') {
      const raiz = path.join(dir, 'livros');
      const itens = await fs.promises.readdir(raiz, {withFileTypes: true}).catch(() => []);
      return itens.filter((e) => e.isDirectory()).map((e) => e.name).sort();
    }
    if (comando === 'casca_livro_ler') {
      try {
        const bytes = await fs.promises.readFile(path.join(dir, 'livros', args.id, args.nome));
        return bytes.toString('base64');
      } catch { return null; }
    }
    if (comando === 'casca_livro_gravar') {
      const alvo = path.join(dir, 'livros', args.id, args.nome);
      await fs.promises.mkdir(path.dirname(alvo), {recursive: true});
      await fs.promises.writeFile(alvo, Buffer.from(args.base64, 'base64'));
      return null;
    }
    throw new Error(`comando inesperado no invoke de disco do E2E: ${comando}`);
  };
}

/**
 * @param {() => boolean} condicao @param {number} timeoutMs
 */
async function esperar(condicao, timeoutMs) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    if (condicao()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return condicao();
}

/**
 * Abre o binário isolado sem SUMMA_NATIVO_CASCA_DIR, espera a cópia e fecha.
 * @param {ReturnType<typeof criarBaseIsolada>} iso @param {string} binario
 * @param {string} destino
 */
async function abrirEEsperarCopia(iso, binario, destino) {
  const log = fs.openSync(path.join(iso.base, 'filho.log'), 'w');
  const filho = lancarAppIsolado(iso, binario, [], {
    exigirCascaDir: false,
    env: ambienteIsolado(iso, {}, {semCascaDir: true}),
    stdio: ['ignore', log, log],
  });
  filho.on('error', () => {});
  let saidaCodigo = 'vivo';
  filho.once('exit', (c, s) => { saidaCodigo = `code=${c} signal=${s}`; });
  /* A cópia aparece antes de cartões e simulados serem convertidos: a marca é o fim de tudo. */
  const copiou = await esperar(() => ['estado.json', 'conversao-lojas-153.json'].every((n) => fs.existsSync(path.join(destino, n))), 60_000);
  if (!copiou) {
    const saida = fs.readFileSync(path.join(iso.base, 'filho.log'), 'utf8');
    const linhas = saida.split('\n').filter((l) => /migr|Summa Nativo:|panic|erro|Exception|reason:|Thread|Crashed/i.test(l)).slice(0, 12);
    const irmaos = fs.existsSync(path.dirname(destino)) ? fs.readdirSync(path.dirname(destino)) : [];
    assert.fail(`cópia não aconteceu em 60s (filho ${saidaCodigo}; irmãos: ${irmaos.join(', ')}); log:\n${linhas.join('\n') || saida.slice(-1500)}`);
  }
  filho.kill('SIGTERM');
  await new Promise((r) => {
    const t = setTimeout(() => { filho.kill('SIGKILL'); r(undefined); }, 5_000);
    filho.once('exit', () => { clearTimeout(t); r(undefined); });
  });
  return copiou;
}

/** O binário para o E2E, ou `null` depois de pular (ou reprovar) o teste. */
function binarioDoE2E(/** @type {import('node:test').TestContext} */ t) {
  const binario = acharBinario();
  const exigir = process.env.E2E_MIGRACAO_EXIGIR === '1';
  if (!binario) {
    if (exigir) {
      assert.fail('binário do porte não encontrado nos caminhos usuais (build antes?)');
    }
    t.skip('binário do porte não construído localmente; o CI roda depois do build');
    return null;
  }
  /* No `npm test` comum (antes do build) um target em cache pode ter o
     binário; não lança app dentro da suíte Node: o passo E2E do CI (e o
     uso local explícito) pede a execução. */
  if (!exigir && process.env.SUMMA_NATIVO_BINARIO_E2E === undefined) {
    t.skip('E2E só roda com E2E_MIGRACAO_EXIGIR=1 ou SUMMA_NATIVO_BINARIO_E2E (passo após o build)');
    return null;
  }
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    if (exigir) assert.fail('Linux sem display: rode sob xvfb-run -a');
    t.skip('Linux sem display; o CI roda o E2E sob xvfb-run');
    return null;
  }
  return binario;
}

test('E2E: binário copia a 1.5.3 sintética para Summa Nativo e os shims leem da cópia', async (t) => {
  const binario = binarioDoE2E(t);
  if (!binario) return;
  const iso = criarBaseIsolada('migracao-pasta-e2e');
  t.after(() => fs.rmSync(iso.base, {recursive: true, force: true}));
  const {mesa, destino} = semear153(iso);
  const antes = inventarioSha256(mesa);

  assert.equal(await abrirEEsperarCopia(iso, binario, destino), true,
    'primeira abertura copiou para Summa Nativo');
  assert.deepEqual(inventarioSha256(mesa), antes, 'origem 1.5.3 intacta por SHA-256/tamanho/data/permissão/link');
  assert.equal(fs.existsSync(path.join(destino, 'electron')), false, 'electron/ não copiado');
  assert.equal(fs.existsSync(path.join(destino, 'opencode')), false, 'opencode/ não copiado');
  assert.equal(fs.existsSync(path.join(destino, 'update.lock')), false, 'trava do app não copiada');
  assert.equal(
    fs.existsSync(path.join(destino, 'learning/Courses/calc-sintetico/Cargo.lock')), true,
    '.lock do aluno copiado');
  const configCopia = JSON.parse(fs.readFileSync(path.join(destino, 'config.json'), 'utf8'));
  assert.equal(fs.realpathSync(configCopia.runtimePath), fs.realpathSync(destino), 'runtimePath é a pasta nova');
  const executavelCopia = path.join(destino, 'ferramenta/run.sh');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(executavelCopia).mode & 0o777, 0o755, 'permissão de execução preservada');
  }
  assert.equal(Math.floor(fs.statSync(executavelCopia).mtimeMs / 1000), 1_200_000_000,
    'data de modificação preservada');

  const invoke = criarInvokeDisco(destino);
  const estudo = criarMetodosEstudo({
    invoke, nucleos,
    cursoAtual: () => ({id: 'calc-sintetico', name: 'Calculo Sintetico'}),
    sessaoAtual: () => ({}),
    agora: () => Date.parse('2026-12-14T12:00:00Z'),
    sementeDeProva: () => false,
  });
  const notas = await estudo.metodos.studyNotesRead();
  assert.equal(notas.items[0].note, 'Limite sintetico');
  const revisao = await estudo.lerItensReview('calc-sintetico');
  assert.equal(revisao[0].question, 'Derivada de x^2');
  const livros = criarMetodosLivros({invoke, nucleos, ajudantes, sementeDeProva: () => false});
  const {livros: lista} = await livros.metodos.livrosListar();
  assert.equal(lista[0].titulo, 'Livro Sintetico E2E');
  const aberto = await livros.metodos.livrosAbrir(ID_LIVRO);
  assert.deepEqual(aberto.leitura.leuAte, {pagina: 8, passo: 3});
  const marcas = await livros.metodos.livrosMarcas(ID_LIVRO);
  assert.deepEqual(marcas.paginas, [{pagina: 5}]);
  assert.equal(marcas.trechos.length, 1);
  assert.equal(marcas.trechos[0].nota, 'Rever antes da prova');
  // Salvar uma página anterior não apaga o leuAte migrado.
  await livros.metodos.livrosSalvarLeitura(ID_LIVRO, {pagina: 5, passo: 1});
  const reaberto = await livros.metodos.livrosAbrir(ID_LIVRO);
  assert.deepEqual(reaberto.leitura.leuAte, {pagina: 8, passo: 3});

  // Segunda abertura não recopia nem sobrescreve o que o porte gravou.
  fs.writeFileSync(path.join(destino, 'estudo/review.json'), '{"marcado":"pelo porte"}');
  await abrirEEsperarCopia(iso, binario, destino);
  assert.equal(fs.readFileSync(path.join(destino, 'estudo/review.json'), 'utf8'),
    '{"marcado":"pelo porte"}');
  assert.deepEqual(inventarioSha256(mesa), antes, 'origem segue intacta após a segunda abertura');
});

/* Conversas, conversa à parte, simulados e cartões: o binário copia e converte,
   e o shim inteiro (`shim-boot.mjs`) abre a Mesa sobre a pasta nova, como a
   pessoa na primeira vez depois da 1.5.3. */

const CONVERSA_A = '11111111-1111-4111-8111-111111111111';
const CONVERSA_B = '22222222-2222-4222-8222-222222222222';
const CONVERSA_LATERAL = '33333333-3333-4333-8333-333333333333';
const LATERAL = 'sc-44444444-4444-4444-8444-444444444444';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG_SHA = crypto.createHash('sha256').update(Buffer.from(PNG, 'base64')).digest('hex');
const sha256 = (/** @type {string} */ texto) => crypto.createHash('sha256').update(texto).digest('hex');
const fala = (/** @type {string} */ role, /** @type {string} */ text) => ({role, content: [{type: 'text', text}]});

/** Acrescenta à semente o que a pessoa tinha no tutor da 1.5.3, com os
 * caminhos absolutos da pasta antiga, como o app antigo gravava. */
function semearTutor153(/** @type {string} */ runtime) {
  const gravar = (/** @type {string} */ rel, /** @type {unknown} */ conteudo) => {
    const alvo = path.join(runtime, rel);
    fs.mkdirSync(path.dirname(alvo), {recursive: true});
    fs.writeFileSync(alvo, Buffer.isBuffer(conteudo) ? conteudo : JSON.stringify(conteudo));
  };
  const conversa = (/** @type {string} */ id) => path.join(runtime, 'conversations', `opencode-${id}.json`);
  const materia = path.join(runtime, 'learning/Courses/calculo');
  const descritor = (/** @type {string} */ id, /** @type {string} */ preview, /** @type {any[]} */ messages) => gravar(`conversations/opencode-${id}.json`, {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: `ses_inventada${id.slice(0, 8)}`, nativeEstablished: true,
    courseId: 'calculo', started: 1734134400000, preview, messages,
  });
  descritor(CONVERSA_A, 'O que é uma derivada?', [
    {role: 'user', content: [{type: 'text', text: 'O que é uma derivada?'}, {type: 'image', attachment: `${PNG_SHA}.png`, mimeType: 'image/png', bytes: Buffer.from(PNG, 'base64').length}]},
    fala('assistant', 'É a taxa de variação instantânea.'),
  ]);
  gravar(`conversations/attachments/opencode-${CONVERSA_A}/${PNG_SHA}.png`, Buffer.from(PNG, 'base64'));
  descritor(CONVERSA_B, 'Resuma o teorema inventado', [fala('user', 'Resuma o teorema inventado'), fala('assistant', 'Resumo do teorema.')]);
  descritor(CONVERSA_LATERAL, 'E por partes?', [fala('user', 'E por partes?')]);

  gravar(`sidechats/${LATERAL}.json`, {
    schemaVersion: 1, id: LATERAL, engine: 'opencode', mainSession: conversa(CONVERSA_A), courseId: 'calculo', createdAt: 1, updatedAt: 2,
    draft: 'rascunho da conversa à parte', delivery: null, contextDeliveredKey: '',
    messages: [fala('user', 'E por partes?'), fala('assistant', 'Por partes também vale.')],
    context: {mainSession: conversa(CONVERSA_A), refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: 'k'},
    claude: conversa(CONVERSA_LATERAL),
  });
  gravar('sidechats/index.json', {version: 1, mapping: {[conversa(CONVERSA_A)]: LATERAL}});

  const pdf = path.join(materia, 'Materiais da Mesa/Simulado Prova 1.pdf');
  gravar('learning/Courses/calculo/Materiais da Mesa/Simulado Prova 1.pdf', Buffer.from('%PDF-1.4 inventado'));
  const rodada = (/** @type {string} */ id, /** @type {object} */ registro) =>
    gravar(`exam-rounds/${sha256(JSON.stringify(['calculo', `opencode-${id}.json`]))}.json`,
      {exam: {id: 'p1', name: 'Prova 1', date: '2024-12-20'}, pdf: {path: pdf, name: 'Simulado Prova 1.pdf'}, ...registro});
  rodada(CONVERSA_A, {phase: 'Entregue', captures: [`data:image/png;base64,${PNG}`], questions: ['Questão inventada um.'],
    key: ['Gabarito um.'], grade: [{correct: false, feedback: 'Faltou justificar.', errorKind: 'method'}]});
  rodada(CONVERSA_B, {phase: 'Tentando', captures: [`data:image/png;base64,${PNG}`], questions: ['Questão ainda aberta.']});

  const cartao = (/** @type {string} */ sufixo, /** @type {object} */ resto) =>
    ({schemaVersion: 1, id: `card-00000000-0000-4000-8000-00000000000${sufixo}`, session: conversa(CONVERSA_A), createdAt: 1734134400000 + Number(sufixo), ...resto});
  gravar(`cards/${sha256(conversa(CONVERSA_A)).slice(0, 40)}.json`, {schemaVersion: 1, session: conversa(CONVERSA_A), cards: [
    cartao('1', {kind: 'quiz', question: 'Quanto é a derivada de x^2?', options: [{label: '2x'}, {label: 'x'}], correctValues: ['2x'],
      state: {$: 'Card', answered: true, correct: true, dismissed: false, send: {$: 'SendState.Sent'}, choice: '2x'}, answer: {selected: ['2x']}}),
    cartao('2', {kind: 'note', title: 'Regra da potência', content: 'Desce o expoente.', state: {$: 'NoteStatus.Pending'}, answer: {}}),
  ]});

  gravar('desk.json', {theme: 'dark', uiLanguage: 'pt-BR', courseId: 'calculo', session: conversa(CONVERSA_A),
    courseStates: {calculo: {session: conversa(CONVERSA_A), sessions: [
      {path: conversa(CONVERSA_A), started: 1734134400000, preview: 'O que é uma derivada?'},
      {path: conversa(CONVERSA_B), started: 1734134400000, preview: 'Resuma o teorema inventado'},
    ]}}});
  fs.writeFileSync(path.join(path.dirname(runtime), 'config.json'), JSON.stringify({
    vaultPath: '', runtimePath: '', courses: [{id: 'calculo', name: 'Cálculo', path: materia}],
  }));
}

/** Os arquivos de uma pasta da cópia como o `Map` da bancada: nome → texto. */
function carregar(/** @type {Map<string, string>} */ mapa, /** @type {string} */ pasta, prefixo = '') {
  for (const nome of fs.existsSync(pasta) ? fs.readdirSync(pasta) : []) {
    const caminho = path.join(pasta, nome);
    if (fs.statSync(caminho).isFile()) mapa.set(`${prefixo}${nome}`, fs.readFileSync(caminho, 'utf8'));
  }
}

test('E2E: depois da cópia, conversas, conversa à parte, simulados e cartões abrem na Mesa', async (t) => {
  const binario = binarioDoE2E(t);
  if (!binario) return;
  const iso = criarBaseIsolada('migracao-pasta-tutor-e2e');
  t.after(() => fs.rmSync(iso.base, {recursive: true, force: true, maxRetries: 5}));
  const {mesa, runtime, destino} = semear153(iso);
  semearTutor153(runtime);
  const antes = inventarioSha256(mesa);
  await abrirEEsperarCopia(iso, binario, destino);
  assert.deepEqual(inventarioSha256(mesa), antes, 'origem 1.5.3 intacta');

  /* A bancada de sempre, com os discos cheios pelo que o binário deixou. */
  const bancada = await import('./apoio-tutor-ferramentas.mjs');
  t.after(bancada.encerrar);
  carregar(bancada.conversas, path.join(destino, 'conversations'));
  carregar(bancada.estudo, path.join(destino, 'estudo'));
  carregar(bancada.laterais, path.join(destino, 'sidechats'), 'sidechats/');
  bancada.estado.salvo = fs.readFileSync(path.join(destino, 'estado.json'), 'utf8');
  const config = JSON.parse(fs.readFileSync(path.join(destino, 'config.json'), 'utf8'));
  Object.assign(bancada.comandosExtras, {
    casca_config: () => ({dir: destino, platform: process.platform, estadoJson: bancada.estado.salvo, pdf: null, medir: false, tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true}),
    casca_config_ler: () => ({existe: true, vault_existe: false, config}),
    casca_legado_ler_base64: (/** @type {any} */ a) => {
      try { return fs.readFileSync(path.join(destino, a.relativo)).toString('base64'); } catch { return null; }
    },
  });
  await import('../casca-real/shim-boot.mjs?migrado');
  const {desk} = /** @type {any} */ (globalThis).window;
  const texto = (/** @type {any[]} */ mensagens) => JSON.stringify(mensagens);

  const aberta = await desk.init();
  assert.equal(aberta.courseId, 'calculo');
  assert.equal(path.basename(aberta.session), `opencode-${CONVERSA_A}.json`, 'abre na conversa em que a pessoa estava');
  /* `realpath` nos dois lados: no macOS o `/var` é um link para `/private/var`. */
  const naCopia = (/** @type {string} */ p) => fs.realpathSync(p).startsWith(fs.realpathSync(destino) + path.sep);
  assert.ok(naCopia(aberta.session), aberta.session);
  /* A tela recebe as mensagens e os cartões do `connect`, logo depois do `init`. */
  const conectada = await desk.connect();
  assert.match(texto(conectada.messages), /O que é uma derivada\?.*taxa de variação/);
  const imagem = conectada.messages[0].content.find((/** @type {any} */ p) => p.type === 'image');
  assert.equal(imagem?.historyMedia?.bytes, Buffer.from(PNG, 'base64').length, 'a imagem enviada continua na conversa');
  assert.deepEqual(conectada.cards.map((/** @type {any} */ c) => c.kind), ['quiz', 'note']);
  assert.match(texto(conectada.cards), /derivada de x\^2.*Regra da potência/);

  const entregue = await desk.examRound('view');
  assert.equal(entregue.phase, 'Entregue');
  assert.equal(entregue.grade[0].feedback, 'Faltou justificar.');
  assert.deepEqual(entregue.captures, [`data:image/png;base64,${PNG}`]);
  assert.ok(naCopia(entregue.pdf.path), entregue.pdf.path);

  const lateral = await desk.sidechatOpen({refs: []});
  assert.match(texto(lateral.messages), /E por partes\?.*Por partes também vale/);
  assert.equal(lateral.draft, 'rascunho da conversa à parte');

  const outra = conectada.sessions.find((/** @type {any} */ s) => path.basename(s.path) === `opencode-${CONVERSA_B}.json`);
  assert.ok(outra, `a outra conversa está na lista: ${texto(conectada.sessions)}`);
  const segunda = await desk.openSession(outra.path);
  assert.match(texto(segunda.messages), /Resumo do teorema/);
  const tentando = await desk.examRound('view');
  assert.equal(tentando.phase, 'Tentando');
  assert.deepEqual(tentando.questions, ['Questão ainda aberta.']);
  assert.equal(tentando.grade, undefined);
});
