// @ts-check
/* Recuperação de modelo recusado com o id do servidor (#528/#551, regressão
   de 7907f561): o descritor da conversa tem `id` UUID local e o `ses_` do
   servidor em `nativeSessionId`; o POST /model da recuperação precisa ir ao
   `ses_` — como o `switchModel` fiel, que posta na rota do adaptador da
   sessão do servidor (`opencode-adapter-controls.mts:178-181`), nunca ao UUID
   local do descritor. Contra o fake do repo servindo em processo
   (`testes-fakes/fake-opencode.mjs`, sem resposta inventada no teste): o
   provedor recusa o modelo (`model_not_found`), o padrão do servidor é
   aplicado na sessão do servidor e a frase é a de "troquei para o padrão". */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {MSG_MODELO_TROCADO} from '../casca-real/tutor-falhas.mjs';
import {createFakeOpencodeServe} from '../testes-fakes/fake-opencode.mjs';

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-modelo-recusado-'));
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/* O catálogo do fluxo de recusa (#577): o modelo recusado com nome e, em
   primeiro lugar, o padrão grátis que o `defaultModelFor` do fake devolve. */
const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'gpt-6.2-astra', providerID: 'openai', name: 'GPT 6.2 Astra', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 2}], limit: {context: 200000}},
];

const serve = await createFakeOpencodeServe({models: MODELOS, failTurn: 'model-not-found'});

const estudo = new Map();
/** Descritores de `conversations/` por nome de arquivo, a loja da sessão desde o grupo 4. @type {Map<string, string>} */
const conversas = new Map();
const ouvintes = new Map();
let fluxoSseAberto = false;

/** O `casca_tutor_http` do Rust: pedido HTTP de verdade ao fake servindo. */
async function ponteTutorHttp(metodo, rota, corpo) {
  const resposta = await fetch(`${serve.url}${rota}`, {
    method: metodo,
    headers: corpo != null ? {'content-type': 'application/json'} : {},
    body: corpo ?? undefined,
  });
  const texto = await resposta.text();
  let payload = null;
  if (texto) { try { payload = JSON.parse(texto); } catch { payload = texto; } }
  return {status: resposta.status, payload};
}

/** O `casca_tutor_sse_abrir` do Rust: lê `/api/event` e encaminha cada quadro
    ao canal `casca-tutor-sse`, como o leitor SSE do app. */
function abrirFluxoSseTutor() {
  if (fluxoSseAberto) return null;
  fluxoSseAberto = true;
  (async () => {
    const resposta = await fetch(`${serve.url}/api/event`, {headers: {accept: 'text/event-stream'}});
    const leitor = /** @type {ReadableStream<Uint8Array>} */ (resposta.body).getReader();
    const decodificador = new TextDecoder();
    let resto = '';
    for (;;) {
      const {done, value} = await leitor.read();
      if (done) break;
      resto += decodificador.decode(value, {stream: true}).replace(/\r\n/g, '\n');
      let at;
      while ((at = resto.indexOf('\n\n')) >= 0) {
        const bloco = resto.slice(0, at);
        resto = resto.slice(at + 2);
        const bruto = bloco.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
        if (!bruto) continue;
        const quadro = JSON.parse(bruto);
        ouvintes.get('casca-tutor-sse')?.({payload: quadro});
      }
    }
  })().catch(() => {});
  return null;
}

async function invokeTauri(comando, args = {}) {
  if (comando === 'casca_config') {
    return {dir: dirBase, estadoJson: null, pdf: null, medir: false,
      tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true};
  }
  if (comando === 'casca_config_ler') {
    return {existe: true, vault_existe: false, config: {
      vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
      courses: [{id: 'curso-b1', name: 'Cálculo', path: path.join(dirBase, 'curso-b1')}],
      hiddenCourses: [], desk: {panels: {}},
    }};
  }
  if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
  if (comando === 'casca_tutor_subir') return serve.url;
  if (comando === 'casca_tutor_sse_abrir') return abrirFluxoSseTutor();
  if (comando === 'casca_tutor_parar') return null;
  if (comando === 'casca_gravar_estado') return null;
  if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
  if (comando === 'casca_zen_ao_vivo') return [];
  if (comando === 'casca_tutor_pasta_conversa') {
    const id = String(args?.id ?? '');
    const valido = id.length > 0 && id.length <= 100 && !id.includes('..') && id !== 'notebook-ink'
      && /^[A-Za-z0-9._-]+$/.test(id);
    if (!valido) throw Error(`casca_tutor_pasta_conversa: recebido id ${JSON.stringify(id)}; esperado segmento seguro.`);
    const pasta = path.join(RAIZ_WORKSPACES, id);
    fs.mkdirSync(pasta, {recursive: true});
    return pasta;
  }
  if (comando === 'casca_tutor_http') return ponteTutorHttp(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
  if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_conversa_gravar') {
    conversas.set(String(args.nome || ''), String(args.texto || ''));
    return path.join(dirBase, 'conversations', String(args.nome || ''));
  }
  if (comando === 'casca_conversa_turno_remover') return conversas.delete(`${String(args.nome || '')}.turn`);
  if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return undefined; }
  if (comando === 'registrar_log') return null;
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => {
  ouvintes.set(canal, fn);
  return () => { ouvintes.delete(canal); };
}}};
globalThis.__TAURI_INTERNALS__ = {invoke: invokeTauri};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

test.after(async () => {
  await serve.close();
  fs.rmSync(dirBase, {recursive: true, force: true});
});

/** O único descritor nativo gravado em `conversations/`. @returns {Record<string, any>} */
function descritorDaConversa() {
  const nomes = [...conversas.keys()].filter((nome) => /^opencode-[0-9a-f-]{36}\.json$/.test(nome));
  assert.equal(nomes.length, 1, `recebido ${JSON.stringify(nomes)}; esperado um descritor opencode-<uuid>.json`);
  return JSON.parse(String(conversas.get(nomes[0])));
}

/** @param {() => boolean} condicao @param {string} descricao */
async function esperarPor(condicao, descricao) {
  for (let volta = 0; volta < 500; volta += 1) {
    if (condicao()) return;
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
  throw new Error(`esperava ${descricao} (10 s)`);
}

test('modelo recusado: o POST /model da recuperação vai ao ses_ do descritor, não ao UUID local', async () => {
  await desk.connect('identidade-modelo-recusado');
  const registro = descritorDaConversa();
  assert.match(registro.id, UUID_RE, 'id do descritor é o UUID local');
  assert.match(String(registro.nativeSessionId || ''), /^ses_/, 'nativeSessionId guarda o ses_ do servidor');
  assert.notEqual(registro.id, registro.nativeSessionId, 'UUID local e ses_ do servidor são distintos');

  await desk.settings({model: {provider: 'openai', id: 'gpt-6.2-astra'}});
  assert.equal(descritorDaConversa().model, 'openai/gpt-6.2-astra', 'escolha do aluno salva antes do turno');

  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  desk.onEvent((/** @type {any} */ evento) => eventos.push(evento));
  await desk.prompt({text: 'pergunta', attemptId: 'run-modelo-recusado'});

  await esperarPor(() => eventos.some((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_MODEL_UNAVAILABLE'),
    'o aviso de recuperação do modelo recusado');

  const aviso = eventos.find((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_MODEL_UNAVAILABLE');
  assert.equal(aviso?.message, MSG_MODELO_TROCADO, 'frase do padrão aplicado ("troquei para o padrão"), não a de escolher outro');
  assert.equal(aviso?.applied, true, 'padrão aplicado na sessão do servidor');

  const ses = registro.nativeSessionId;
  const postsPadrao = serve.requests.filter((r) => r.method === 'POST' && r.url === `/api/session/${ses}/model`
    && r.body?.model?.id === 'deepseek-v4.1-flash-free');
  assert.equal(postsPadrao.length, 1, 'POST /model do padrão no ses_ do servidor');
  assert.equal(serve.requests.some((r) => r.method === 'POST' && r.url === `/api/session/${registro.id}/model`), false,
    'nenhum POST /model no UUID local do descritor (regressão de 7907f561)');

  assert.equal(descritorDaConversa().model, 'opencode/deepseek-v4.1-flash-free', 'seleção trocada para o padrão do servidor');
});
