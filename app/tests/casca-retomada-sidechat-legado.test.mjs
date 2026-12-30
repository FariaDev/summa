// @ts-check
/* Retomada de chat lateral legado opencode da 1.5.3 (Decisão A do Duet):
   na fiel o lateral opencode retoma com `connectSide` — o `ses_` mora no
   descritor nativo (`conversations/opencode-<uuid>.json`) apontado pelo
   `nativePath`/`claude` do descritor lateral, e o adaptador o readmite no
   servidor (`GET` → `POST {id}` se o servidor não o conhece). A fiel retoma
   também o lateral NÃO estabelecido: o `connectSide` passa
   `resume: record.nativeEstablished` e, com `false`, o adaptador cria/adota
   a sessão no servidor (com o `ses_` do descritor, ou cunhando um novo);
   pi/claude nem canal têm (`createEngine` fiel só conhece opencode). Este
   teste sobe o shim-boot real (invoke fake: FS legado sintético no layout
   da fiel + servidor OpenCode fake com estado) e prova: lateral opencode
   com `nativeEstablished: true` + `ses_` válido abre adotado na loja
   própria `sidechats.json`, garante o `ses_` no servidor, envia turno e
   persiste antigo+novo; o não estabelecido sem `ses_` retoma com id
   cunhado na loja própria — com os arquivos legados byte a byte intactos
   (SHA-256 antes/depois). Pi e claude seguem somente leitura e recusam
   envio nomeadamente. Falha sem a fatia (prompt recusado como leitura). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ehRetomavelLateralLegado} from '../casca-real/leitor-legado.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {lerIndiceLateralDoMapa, lerLateralDoMapa, tratarComandoLateral} from './ajuda-loja-lateral.mjs';

const U_MAIN = '22222222-2222-4222-8222-222222222222';
const U_SL = '55555555-5555-4555-8555-555555555555';
const U_SL2 = '66666666-6666-4666-8666-666666666666';
const U_SL3 = '77777777-7777-4777-8777-777777777777';
const U_SL4 = '88888888-8888-4888-8888-888888888888';
const SES_PRINCIPAL = 'ses_principal_legado1';
const SES_LATERAL = 'ses_lateral_legado1';
const BASE_ANTIGA = '/pasta-antiga-da-1.5.3';
const T = (s) => 1700000000000 + s * 1000;
const abs = (/** @type {string} */ rel) => `${BASE_ANTIGA}/${rel}`;

const arqMain = `conversations/opencode-${U_MAIN}.json`;
const arqNat1 = `conversations/opencode-${U_SL}.json`;
const arqNat2 = `conversations/opencode-${U_SL2}.json`;
const arqNat4 = `conversations/claude-${U_SL4}.json`;
const SC1 = `sc-${U_SL}`;
const SC2 = `sc-${U_SL2}`;
const SC3 = `sc-${U_SL3}`;
const SC4 = `sc-${U_SL4}`;
const ENVELOPE = '[Contexto do chat lateral]\ndigest congelado\n[Fim do contexto do chat lateral]\n\n';

const descritorMain = {
  schemaVersion: 1, engine: 'opencode', id: U_MAIN, nativeSessionId: SES_PRINCIPAL,
  nativeEstablished: true, courseId: 'curso-b1', started: T(1), preview: 'Conversa principal legada',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'O que é fração?'}]},
    {role: 'assistant', content: [{type: 'text', text: 'Fração é parte do todo.'}]},
  ],
};
const nativoLateral = {
  schemaVersion: 1, engine: 'opencode', id: U_SL, nativeSessionId: SES_LATERAL,
  nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: '',
  model: 'opencode/modelo-lateral',
  messages: [
    {role: 'user', content: [{type: 'text', text: `${ENVELOPE}Me ajude com fração`}]},
    {role: 'assistant', content: [{type: 'text', text: 'Claro, vamos por partes.'}]},
  ],
};
const nativoNaoEstabelecido = {
  schemaVersion: 1, engine: 'opencode', id: U_SL2, nativeSessionId: null,
  nativeEstablished: false, courseId: 'curso-b1', started: T(3), preview: '',
  messages: [{role: 'user', content: [{type: 'text', text: 'pergunta sem resposta'}]}],
};
const nativoClaude = {
  schemaVersion: 1, engine: 'claude', id: U_SL4, nativeSessionId: U_SL4,
  nativeEstablished: true, courseId: 'curso-b1', started: T(4), preview: '',
  messages: [{role: 'user', content: [{type: 'text', text: 'oi'}]}],
};
const contextoBase = (/** @type {string} */ mainAbs) => ({
  /* O digest fiel sempre abre com o CONTEXT_START (`montarSnapshot`); o corte
     de exibição depende disso, como no envelope das falas antigas. */
  mainSession: mainAbs, refs: [], study: {title: '', xopp: ''}, at: T(2),
  digest: '[Contexto do chat lateral]\ndigest congelado', key: 'chave-1',
});
const lateralRetomavelDisco = {
  schemaVersion: 1, id: SC1, engine: 'opencode', mainSession: abs(arqMain), courseId: 'curso-b1',
  createdAt: T(2), updatedAt: T(3), draft: '', delivery: null,
  messages: [
    {role: 'user', content: [{type: 'text', text: `${ENVELOPE}Me ajude com fração`}]},
    {role: 'assistant', content: [{type: 'text', text: 'Claro, vamos por partes.'}]},
  ],
  context: contextoBase(abs(arqMain)), contextDeliveredKey: '', claude: abs(arqNat1),
};
const lateralNaoEstabelecidoDisco = {
  schemaVersion: 1, id: SC2, engine: 'opencode', mainSession: abs(arqMain), courseId: 'curso-b1',
  createdAt: T(3), updatedAt: T(3), draft: '', delivery: null,
  messages: [{role: 'user', content: [{type: 'text', text: 'pergunta sem resposta'}]}],
  context: contextoBase(abs(arqMain)), contextDeliveredKey: '', claude: abs(arqNat2),
};
const lateralPiDisco = {
  schemaVersion: 1, id: SC3, engine: 'pi', mainSession: abs(arqMain), courseId: 'curso-b1',
  createdAt: T(3), updatedAt: T(3), draft: '', delivery: null, session: 'pi-sess-legado', claude: null,
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Explique derivada'}]},
    {role: 'assistant', content: [{type: 'text', text: 'Derivada é taxa de variação.'}]},
  ],
  context: contextoBase(abs(arqMain)), contextDeliveredKey: '',
};
const lateralClaudeDisco = {
  schemaVersion: 1, id: SC4, engine: 'claude', mainSession: abs(arqMain), courseId: 'curso-b1',
  createdAt: T(4), updatedAt: T(4), draft: '', delivery: null,
  messages: [{role: 'user', content: [{type: 'text', text: 'oi'}]}],
  context: contextoBase(abs(arqMain)), contextDeliveredKey: '', claude: abs(arqNat4),
};

/** @type {Map<string, string>} FS virtual legado (relativo → texto) */
const legadoVirtual = new Map([
  [arqMain, JSON.stringify(descritorMain)],
  [arqNat1, JSON.stringify(nativoLateral)],
  [arqNat2, JSON.stringify(nativoNaoEstabelecido)],
  [arqNat4, JSON.stringify(nativoClaude)],
  [`sidechats/${SC1}.json`, JSON.stringify(lateralRetomavelDisco)],
  [`sidechats/${SC2}.json`, JSON.stringify(lateralNaoEstabelecidoDisco)],
  [`sidechats/${SC3}.json`, JSON.stringify(lateralPiDisco)],
  [`sidechats/${SC4}.json`, JSON.stringify(lateralClaudeDisco)],
  ['sidechats/index.json', JSON.stringify({version: 1, mapping: {[abs(arqMain)]: SC1}})],
]);
/** SHA-256 por arquivo legado: a prova byte a byte (antes = depois). */
const hashLegado = () => new Map([...legadoVirtual.entries()]
  .map(([rel, texto]) => [rel, createHash('sha256').update(texto).digest('hex')]));
const hashesAntes = hashLegado();

/* ---- unidade: o predicado espelha o `resume` do connectSide fiel ---- */

test('lateral legado: opencode retoma estabelecido ou não; pi/claude não', () => {
  const lado = {engine: 'opencode'};
  const nativo = {engine: 'opencode', nativeEstablished: true, nativeSessionId: SES_LATERAL, invalid: false};
  assert.equal(ehRetomavelLateralLegado(lado, nativo), true);
  /* Fiel: `connectSide` com `resume: false` cria/adota a sessão no servidor. */
  assert.equal(ehRetomavelLateralLegado(lado, {...nativo, nativeEstablished: false}), true);
  assert.equal(ehRetomavelLateralLegado(lado, {...nativo, nativeEstablished: false, nativeSessionId: null}), true);
  assert.equal(ehRetomavelLateralLegado(lado, {...nativo, nativeSessionId: ''}), true, 'projeção do null do leitor');
  assert.equal(ehRetomavelLateralLegado(lado, {...nativo, nativeSessionId: U_SL}), false, 'uuid não é ses_');
  assert.equal(ehRetomavelLateralLegado({engine: 'claude'}, nativo), false);
  assert.equal(ehRetomavelLateralLegado({engine: 'pi'}, null), false);
  assert.equal(ehRetomavelLateralLegado(lado, null), false, 'sem descritor nativo não há o que retomar');
  assert.equal(ehRetomavelLateralLegado(lado, {...nativo, invalid: true}), false);
  assert.equal(ehRetomavelLateralLegado(null, nativo), false);
});

/* ---- fiação no shim-boot (window.desk real, invoke fake com servidor) ---- */

/** @type {Map<string, string>} descritores nativos próprios (`conversations/*.json`) */
const conversasProprias = new Map();
/** @type {Map<string, string>} lojas próprias do porte (`estudo/*.json`) */
const estudoVirtual = new Map([
  ['tutor-sessoes.json', JSON.stringify({
    counter: 1, current: 'ses_local_1',
    sessions: [{id: 'ses_local_1', path: 'tutor/ses_local_1', label: 'Conversa 1',
      preview: 'Porte atual', started: T(10), engine: 'opencode', origin: 'mesa', model: ''}],
    selecao: null, resumos: {},
  })],
]);

/** Servidor OpenCode fake com estado: sessões por `ses_` (nasce vazio). */
const servidorSessoes = new Map();
let contadorServe = 0;
/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'm2', providerID: 'opencode', name: 'Modelo 2', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
]};

/**
 * O `casca_tutor_http` fake: cria/reaproveita sessão pelo id (como o serve
 * real), aceita prompt gravando o turno do aluno.
 * @param {string} metodo @param {string} rota @param {string | null} corpoTexto
 * @returns {{status: number, payload: any}}
 */
function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  chamadasTutor.push({metodo, rota, corpo});
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_fake_${++contadorServe}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && rota.startsWith('/api/integration')) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/command')) return {status: 200, payload: {data: []}};
  const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
  if (casa) {
    const id = decodeURIComponent(casa[1]);
    const cauda = casa[2] || '';
    const sessao = servidorSessoes.get(id);
    if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
    if (metodo === 'POST' && cauda === '/prompt') {
      const idMensagem = String(corpo?.id || `msg_${Date.now()}`);
      sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
      return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
    }
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-retomada-lateral', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode', capturarDisponivel: true};
    }
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: false, config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [{id: 'curso-b1', name: 'Curso B1', path: '/tmp/curso-b1'}],
        hiddenCourses: [], desk: {panels: {}},
      }};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-retomada-lateral/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
    if (comando === 'casca_estudo_ler') return estudoVirtual.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudoVirtual.set(args.nome, args.texto); return undefined; }
    if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudoVirtual, base: '/tmp/casca-teste-retomada-lateral'});
    if (comando === 'casca_conversa_ler') return conversasProprias.get(String(args.nome)) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasProprias.set(String(args.nome), String(args.texto));
      return `/tmp/casca-teste-retomada-lateral/conversations/${args.nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') {
      const nome = `${String(args.nome || '')}.turn`;
      if (!conversasProprias.has(nome)) return false;
      conversasProprias.delete(nome);
      return true;
    }
    if (comando === 'casca_conversa_anexo_gravar') {
      const rel = `conversations/attachments/${String(args.nome || '').slice(0, -'.json'.length)}/${String(args.anexo || '')}`;
      if (!conversasProprias.has(rel)) conversasProprias.set(rel, Buffer.from(String(args.base64 || ''), 'base64').toString('base64'));
      return `/tmp/casca-teste-retomada-lateral/${rel}`;
    }
    if (comando === 'casca_legado_listar') {
      return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
    }
    if (comando === 'casca_legado_ler') return legadoVirtual.get(args.relativo) ?? null;
    if (comando === 'casca_legado_ler_base64') {
      const texto = legadoVirtual.get(args.relativo);
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

/** @param {Map<string, string>} mapa @returns {Map<string, string>} cópia rasa */
const copiaDe = (mapa) => new Map(mapa);
/** Lojas alteradas entre duas cópias do FS próprio (nome → antes/depois difere). */
const lojasMudadas = (/** @type {Map<string, string>} */ antes) => {
  const nomes = new Set([...antes.keys(), ...estudoVirtual.keys()]);
  return [...nomes].filter((nome) => antes.get(nome) !== estudoVirtual.get(nome)).sort();
};

test('abrir o lateral legado retomável adota na loja própria com o ses_ do nativo', async () => {
  await desk.openSession(`legado:${arqMain}`);
  const aposAbrirPrincipal = copiaDe(estudoVirtual);
  const carga = await desk.sidechatOpen({});
  assert.equal(carga.id, SC1);
  assert.equal(carga.engine, 'opencode');
  assert.equal(carga.model, 'opencode/modelo-lateral', 'modelo vem do descritor nativo, como o storedModel fiel');
  assert.deepEqual(carga.messages.map((/** @type {any} */ m) => m.content[0].text),
    ['Me ajude com fração', 'Claro, vamos por partes.'], 'histórico antigo sem o envelope, como hoje');
  assert.ok(!servidorSessoes.has(SES_LATERAL), 'abrir não sobe o canal no servidor');
  const adotado = lerLateralDoMapa(estudoVirtual, SC1);
  assert.ok(adotado, 'descritor adotado mora em sidechats/sc-<uuid>.json');
  assert.equal(Object.hasOwn(adotado, 'serverId'), false);
  assert.equal(Object.hasOwn(adotado, 'nativeId'), false);
  assert.equal(Object.hasOwn(adotado, 'nativeSessionId'), false);
  assert.equal(adotado.legado, undefined, 'adotado não é mais somente-leitura');
  assert.equal(adotado.legadoRaiz, undefined, 'sem marcador que a fiel não guarda');
  const nativoAdotado = JSON.parse(conversasProprias.get(`opencode-${U_SL}.json`) || '{}');
  assert.equal(nativoAdotado.id, U_SL, 'descritor nativo próprio com o record.id UUID da fiel');
  assert.equal(nativoAdotado.nativeSessionId, SES_LATERAL, 'o ses_ do nativo fica no descritor nativo');
  assert.equal(nativoAdotado.importedPrefixLength, 0, 'adoção legada grava importedPrefixLength no primeiro arquivo, como o onMessages fiel');
  assert.equal(adotado.claude, `/tmp/casca-teste-retomada-lateral/conversations/opencode-${U_SL}.json`);
  assert.equal(lerIndiceLateralDoMapa(estudoVirtual)?.mapping?.[`legado:${arqMain}`], SC1);
  assert.deepEqual(lojasMudadas(aposAbrirPrincipal), [`sidechats/${SC1}.json`, 'sidechats/index.json'].sort(), 'só a loja própria do lateral mudou');
  assert.deepEqual(hashLegado(), hashesAntes, 'arquivos legados byte a byte intactos na adoção');
});

test('aquecer e enviar no lateral adotado: GET 404 → POST mesmo id, turno persiste na loja', async () => {
  const aquecido = await desk.sidechatWarm({id: SC1});
  assert.deepEqual(aquecido, {warmed: true});
  assert.ok(servidorSessoes.has(SES_LATERAL), 'ses_ legado recriado no servidor do porte');
  const indiceGet = chamadasTutor.findIndex((c) => c.metodo === 'GET' && c.rota === `/api/session/${SES_LATERAL}`);
  const indicePost = chamadasTutor.findIndex((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === SES_LATERAL);
  assert.ok(indiceGet >= 0 && indicePost > indiceGet, 'GET da sessão antes do POST com o mesmo id (admitSession fiel)');

  const aposAquecer = copiaDe(estudoVirtual);
  const envio = await desk.sidechatPrompt({id: SC1, text: 'continua daí'});
  assert.equal(envio.sent, true, `turno aceito no lateral adotado: ${JSON.stringify(envio)}`);
  const postPrompt = chamadasTutor.find((c) => c.metodo === 'POST' && c.rota === `/api/session/${SES_LATERAL}/prompt`);
  assert.ok(postPrompt, 'prompt foi ao servico do ses_ legado');
  /* Sem a rota de instruções neste fake, a fiel cai no modo prefixo
     (`opencode-adapter.cjs:233-239`) e o primeiro envio leva o `tutorPrompt()`
     marcado por `markTutorPrompt` (`tutor-prompt-text.mjs:7-8,40-42`;
     `opencode-adapter.cjs:393-394`); o envelope do lateral vem depois. */
  assert.ok(String(postPrompt.corpo?.text || '').startsWith('[[mesa-tutor-prompt]]\nVocê é o tutor da Summa:'),
    'sem canal, o primeiro envio abre com o marcador fiel e o prefixo do tutor (opencode-adapter.cjs:393-394)');
  assert.ok(String(postPrompt.corpo?.text || '').includes('\n[[/mesa-tutor-prompt]]\n\n[Contexto do chat lateral]'),
    'fecho do marcador antes do envelope congelado (tutor-prompt-text.mjs:40-42)');
  assert.ok(String(postPrompt.corpo?.text || '').endsWith('continua daí'));

  const lida = await desk.sidechatRead({id: SC1});
  assert.deepEqual(lida.messages.map((/** @type {any} */ m) => m.content[0].text),
    ['Me ajude com fração', 'Claro, vamos por partes.', 'continua daí'], 'antigo + novo, sem duplicar');
  const descritor1 = lerLateralDoMapa(estudoVirtual, SC1);
  assert.equal(descritor1?.messages?.length, 3, 'turno persistido na loja própria');
  assert.equal(descritor1?.delivery?.status, 'accepted');
  assert.deepEqual(lojasMudadas(aposAquecer), [`sidechats/${SC1}.json`], 'envio só escreve o descritor do lateral');
  assert.deepEqual(hashLegado(), hashesAntes, 'legado byte a byte intacto depois do envio');
});

test('lateral opencode não estabelecido adota e aquece com ses cunhado', async () => {
  /* O envio com turno assentado é provado no harness direto abaixo: no boot
     o tradutor lateral único segue ocupado pelo turno do SC1 (o fake HTTP
     não emite SSE de conclusão), e o `waitTurn` é o desenho do porte. */
  const lida2 = await desk.sidechatRead({id: SC2});
  assert.equal(lida2.messages[0].content[0].text, 'pergunta sem resposta', 'leitura histórica preservada');
  assert.deepEqual(await desk.sidechatWarm({id: SC2}), {warmed: true}, 'aquecer o não estabelecido sobe o canal, como na fiel');
  const adotado2 = lerLateralDoMapa(estudoVirtual, SC2);
  assert.ok(adotado2, 'lateral não estabelecido adotado na loja própria');
  assert.equal(adotado2.legado, undefined, 'adotado não é somente leitura');
  assert.equal(adotado2.legadoRaiz, undefined);
  const nativoAdotado2 = JSON.parse(conversasProprias.get(`opencode-${U_SL2}.json`) || '{}');
  assert.equal(nativoAdotado2.id, U_SL2, 'descritor nativo próprio com o record.id do não estabelecido');
  assert.match(String(nativoAdotado2.nativeSessionId), /^ses_fake_\d+$/, 'ses_ cunhado pelo servidor (admitSession fiel)');
  assert.ok(servidorSessoes.has(nativoAdotado2.nativeSessionId), 'sessão cunhada criada no servidor do porte');
  const postAdotado2 = chamadasTutor.findLast((c) => c.metodo === 'POST' && c.rota === '/api/session'
    && c.corpo?.location?.directory === `/tmp/casca-teste-retomada-lateral/runtime/opencode-workspaces/${U_SL2}`);
  assert.ok(postAdotado2, 'POST /api/session do lateral não estabelecido');
  assert.equal('id' in (postAdotado2?.corpo || {}), false, 'POST do lateral novo nasce sem id: o servidor cunha o ses_');
  assert.equal(postAdotado2?.corpo?.title, 'Summa');
  assert.deepEqual(hashLegado(), hashesAntes, 'arquivos legados byte a byte intactos');
});

test('lateral pi antigo não abre (cortado 18/12); claude legado segue somente leitura e nada criam', async () => {
  const sessoesAntes = servidorSessoes.size;
  await assert.rejects(() => desk.sidechatRead({id: SC3}), /err\.sidechat\.notFound/,
    'lateral pi legado não é reconhecido');
  await assert.rejects(() => desk.sidechatPrompt({id: SC3, text: 'continua?'}), /err\.sidechat\.notFound/,
    'prompt no lateral pi legado recusa');
  const recusado4 = await desk.sidechatPrompt({id: SC4, text: 'continua?'});
  assert.equal(recusado4.sent, false, 'lateral claude legado segue somente leitura');
  assert.match(String(recusado4.error || ''), /legacyReadOnly/);
  assert.deepEqual(await desk.sidechatWarm({id: SC4}), {warmed: false}, 'aquecer claude não sobe canal');
  await assert.rejects(desk.sidechatSave({id: SC4, draft: 'x'}), /legacyReadOnly/);
  assert.equal(servidorSessoes.size, sessoesAntes, 'nenhuma sessão criada para os somente leitura');
  for (const id of [SC3, SC4]) {
    assert.equal(lerLateralDoMapa(estudoVirtual, id), null, `${id} não foi adotado nem copiado`);
  }
  assert.deepEqual(hashLegado(), hashesAntes, 'leituras e recusas não tocaram o legado');
});

/* ---- canal direto: SSE do turno e métodos próprios sobre o adotado ---- */

/**
 * @param {{scId?: string, disco?: any, tokenNativo?: string, nativeSessionId?: string, modelo?: string | null, nativeId?: string}} [opcoes]
 * @returns {Promise<any>} o lateral direto com o legado retomável injetado
 */
async function montarLateralDireto(opcoes = {}) {
  const {scId = SC1, disco = lateralRetomavelDisco, tokenNativo = `legado:${arqNat1}`,
    nativeSessionId = SES_LATERAL, modelo = 'opencode/modelo-lateral', nativeId = U_SL} = opcoes;
  /** @type {Map<string, string>} */
  const arquivos = new Map();
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const http = [];
  /** @type {Set<string>} */
  const sessoes = new Set();
  const tokenMain = `legado:${arqMain}`;
  const legadoDireto = {
    ...disco, legado: true, mainSession: tokenMain,
    context: {...contextoBase(abs(arqMain)), mainSession: tokenMain},
    retomadaLegada: {nativeSessionId, model: modelo, token: tokenNativo, nativeId},
  };
  let contador = 0;
  let contadorSessoes = 0;
  const lateral = criarLateral({
    invoke: async (comando, args = {}) => {
      if (comando === 'casca_estudo_ler') return arquivos.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { arquivos.set(String(args.nome), String(args.texto)); return null; }
      if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: arquivos});
      if (comando === 'casca_conversa_ler') return arquivos.get(`conversations/${args.nome}`) ?? null;
      if (comando === 'casca_conversa_gravar') {
        arquivos.set(`conversations/${args.nome}`, String(args.texto));
        return `/tmp/casca/conversations/${args.nome}`;
      }
      if (comando === 'casca_conversa_turno_remover') {
        const rel = `conversations/${String(args.nome || '')}.turn`;
        if (!arquivos.has(rel)) return false;
        arquivos.delete(rel);
        return true;
      }
      if (comando === 'casca_conversa_anexo_gravar') {
        const rel = `conversations/attachments/${String(args.nome || '').slice(0, -'.json'.length)}/${String(args.anexo || '')}`;
        if (!arquivos.has(rel)) arquivos.set(rel, Buffer.from(String(args.base64 || ''), 'base64').toString('base64'));
        return `/tmp/casca/${rel}`;
      }
      if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca/runtime/opencode-workspaces/${args.id}`;
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      return null;
    },
    tutorHttp: async (metodo, rota, corpo) => {
      http.push({metodo, rota, corpo});
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
      if (metodo === 'GET' && rota.startsWith('/api/session/')) {
        const idSessao = decodeURIComponent(rota.slice('/api/session/'.length).split('/')[0]);
        return sessoes.has(idSessao) ? {status: 200, payload: {data: {id: idSessao}}} : {status: 404, payload: null};
      }
      if (metodo === 'POST' && rota === '/api/session') {
        const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_direto_${++contadorSessoes}`;
        sessoes.add(id);
        return {status: 200, payload: {data: {id}}};
      }
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
      if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
      if (metodo === 'POST' && rota.endsWith('/prompt')) return {status: 200, payload: {id: corpo.id, type: 'user'}};
      return {status: 200, payload: {}};
    },
    garantirTutor: async () => {},
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    dirCasca: () => '/tmp/casca',
    sessaoPrincipal: () => ({id: tokenMain, path: tokenMain, courseId: 'curso-b1'}),
    historicoPrincipal: async () => [],
    estudoAtual: () => ({title: '', xopp: ''}),
    estudoDesligado: () => true,
    nomeCurso: () => '',
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => null,
    tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
    uuid: () => `00000000-0000-4000-8000-${String(++contador).padStart(12, '0')}`,
    lerLateralLegado: async () => ({mapping: {[tokenMain]: scId}, descriptors: {[scId]: legadoDireto}}),
  });
  /** @param {string} texto */
  const turnoCompleto = (texto) => {
    lateral.rotaSseQuadro({type: 'session.step.started', data: {sessionID: SES_LATERAL, assistantMessageID: 'msg_lat1'}});
    lateral.rotaSseQuadro({type: 'session.text.ended', data: {sessionID: SES_LATERAL, assistantMessageID: 'msg_lat1', text: texto}});
    lateral.rotaSseQuadro({type: 'session.execution.succeeded', data: {sessionID: SES_LATERAL}});
  };
  return {lateral, http, arquivos, turnoCompleto};
}

test('adotado: turno SSE entra no histórico e persiste; salvar e modelo funcionam na loja', async () => {
  const {lateral, http, arquivos, turnoCompleto} = await montarLateralDireto();
  const aberta = await lateral.metodos.sidechatOpen({});
  assert.equal(aberta.id, SC1);
  assert.equal(aberta.model, 'opencode/modelo-lateral');
  const envio = await lateral.metodos.sidechatPrompt({id: SC1, text: 'e agora?'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const indiceGet = http.findIndex((c) => c.metodo === 'GET' && c.rota === `/api/session/${SES_LATERAL}`);
  const indicePost = http.findIndex((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === SES_LATERAL);
  assert.ok(indiceGet >= 0 && indicePost > indiceGet, 'canal do adotado: GET 404 → POST mesmo ses_');

  turnoCompleto('Resposta nova do lateral.');
  const lida = await lateral.metodos.sidechatRead({id: SC1});
  assert.deepEqual(lida.messages.map((/** @type {any} */ m) => m.content[0].text),
    ['Me ajude com fração', 'Claro, vamos por partes.', 'e agora?', 'Resposta nova do lateral.']);
  let descritor = lerLateralDoMapa(arquivos, SC1);
  assert.equal(descritor?.messages?.length, 4, 'resposta do SSE persistida na loja própria');
  assert.equal(descritor?.delivery?.status, 'settled');

  const salvo = await lateral.metodos.sidechatSave({id: SC1, draft: 'rascunho novo'});
  assert.deepEqual(salvo, {ok: true, draft: 'rascunho novo'});
  const trocado = await lateral.metodos.sidechatSetModel({id: SC1, model: {id: 'm2', provider: 'opencode'}});
  assert.equal(trocado.model, 'opencode/m2');
  descritor = lerLateralDoMapa(arquivos, SC1);
  assert.equal(descritor?.draft, 'rascunho novo');
  assert.equal(Object.hasOwn(descritor || {}, 'model'), false);
  assert.equal(Object.hasOwn(descritor || {}, 'nativeSessionId'), false);
  const nativo = JSON.parse(arquivos.get(`conversations/opencode-${U_SL}.json`) || '{}');
  assert.equal(nativo.model, 'opencode/m2', 'modelo gravado no descritor nativo');
  assert.equal(nativo.nativeSessionId, SES_LATERAL, 'vínculo com o ses_ legado mantido no descritor nativo');
  assert.equal(Object.hasOwn(descritor || {}, 'serverId'), false);
});

test('adotado sem ses_: servidor cunha o id, prompt adota e persiste, turno assenta', async () => {
  const {lateral, http, arquivos} = await montarLateralDireto({
    scId: SC2, disco: lateralNaoEstabelecidoDisco, tokenNativo: `legado:${arqNat2}`,
    nativeSessionId: '', modelo: null, nativeId: U_SL2,
  });
  const aberta = await lateral.metodos.sidechatOpen({});
  assert.equal(aberta.id, SC2);
  assert.deepEqual(aberta.messages.map((/** @type {any} */ m) => m.content[0].text), ['pergunta sem resposta']);
  const envio = await lateral.metodos.sidechatPrompt({id: SC2, text: 'continua?'});
  assert.equal(envio.sent, true, `turno aceito no lateral não estabelecido: ${JSON.stringify(envio)}`);
  const nativoAntes = JSON.parse(arquivos.get(`conversations/opencode-${U_SL2}.json`) || '{}');
  const serverId = String(nativoAntes.nativeSessionId || '');
  assert.match(serverId, /^ses_direto_\d+$/, 'id cunhado pelo servidor e adotado no descritor nativo');
  const postCriacao = http.find((c) => c.metodo === 'POST' && c.rota === '/api/session');
  assert.ok(postCriacao, 'POST /api/session criou a sessão');
  assert.equal('id' in (postCriacao?.corpo || {}), false, 'POST do lateral novo nasce sem id: o servidor cunha o ses_');
  assert.ok(http.some((c) => c.metodo === 'POST' && c.rota === `/api/session/${serverId}/prompt`),
    'prompt foi ao serviço da sessão cunhada');

  lateral.rotaSseQuadro({type: 'session.step.started', data: {sessionID: serverId, assistantMessageID: 'msg_lat2'}});
  lateral.rotaSseQuadro({type: 'session.text.ended', data: {sessionID: serverId, assistantMessageID: 'msg_lat2', text: 'Resposta do lateral não estabelecido.'}});
  lateral.rotaSseQuadro({type: 'session.execution.succeeded', data: {sessionID: serverId}});
  const lida = await lateral.metodos.sidechatRead({id: SC2});
  assert.deepEqual(lida.messages.map((/** @type {any} */ m) => m.content[0].text),
    ['pergunta sem resposta', 'continua?', 'Resposta do lateral não estabelecido.']);
  const descritor2 = lerLateralDoMapa(arquivos, SC2);
  assert.equal(descritor2?.messages?.length, 3, 'antigo + turno assentado na loja própria');
  const nativoDepois = JSON.parse(arquivos.get(`conversations/opencode-${U_SL2}.json`) || '{}');
  assert.equal(nativoDepois.nativeSessionId, serverId, 'vínculo cunhado mantido no descritor nativo');
  assert.equal(Object.hasOwn(descritor2 || {}, 'legadoRaiz'), false);
});
