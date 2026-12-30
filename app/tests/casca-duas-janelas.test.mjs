// @ts-check
/* A janela solta do chat lateral carrega a casca inteira com uma cópia própria
   do estado. Aqui as duas janelas sobem do shim real sobre o mesmo disco falso
   e trocam eventos como no Tauri: ouvinte sem alvo recebe também o que foi
   endereçado à outra janela. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {LATERAL, permissoesDe} from './apoio-acl.mjs';

const espera = (ms = 30) => new Promise((resolver) => setTimeout(resolver, ms));

/** @typedef {{desk: any, escutas: Record<string, (evento: any) => void>, comandos: Array<[string, any]>, recusados: string[],
 *   usar: (tarefa: () => any) => Promise<any>}} Janela */

const ESCOLHA = {app: 'Blocos', key: 'blocos'};

class Mesa {
  constructor(estado = {}) {
    this.disco = JSON.stringify(estado);
    /** @type {Record<string, string>} */
    this.estudo = {};
    /** @type {Record<string, string>} */
    this.conversas = {};
    /** @type {any[]} */
    this.aCaminho = [];
    /** @type {Janela[]} */
    this.janelas = [];
    /** Com um tutor, responde aos pedidos HTTP dele. @type {((args: any) => any) | null} */
    this.tutor = null;
    /** Leva os avisos à lateral e os pedidos à principal. @type {((args: any) => void) | null} */
    this.entregarAviso = null;
    /** @type {((args: any) => void) | null} */
    this.entregarPedido = null;
  }

  /** O estado que está no disco agora. */
  salvo() { return JSON.parse(this.disco); }

  /** Entrega a todas as janelas, uma por vez, cada uma com o próprio `invoke`. */
  async emitir(/** @type {string} */ canal, /** @type {any} */ payload) {
    for (const janela of this.janelas) await janela.usar(() => janela.escutas[canal]?.({payload}));
  }

  /** O que a lateral mandou à principal e ainda não chegou. */
  async entregar() {
    for (const mudanca of this.aCaminho.splice(0)) await this.emitir('casca-sidechat-estado', mudanca);
  }

  /** @param {'principal' | 'mesa-sidechat'} rotulo @param {string} nome @returns {Promise<Janela>} */
  async abrir(rotulo, nome) {
    /** @type {Janela} */
    const janela = {desk: null, escutas: {}, comandos: [], recusados: [], usar: async (tarefa) => {
      const anterior = globalThis.__TAURI_INTERNALS__;
      globalThis.__TAURI_INTERNALS__ = {metadata: {currentWindow: {label: rotulo}}, invoke};
      try {
        const saida = await tarefa();
        await espera();
        return saida;
      } finally { globalThis.__TAURI_INTERNALS__ = anterior; }
    }};
    const permitidos = permissoesDe(rotulo);
    const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      janela.comandos.push([comando, args]);
      if (!permitidos.has(comando)) {
        janela.recusados.push(comando);
        throw `Command ${comando} not allowed by ACL`;
      }
      if (comando === 'casca_config') {
        return {dir: '/tmp/duas-janelas', estadoJson: this.disco, pdf: null, medir: false, tutorFake: false,
          tutorReal: !!this.tutor, tutorBinario: this.tutor ? '/fake/opencode' : '', capturarDisponivel: true, atualizadorCheck: true, livre: false};
      }
      if (comando === 'casca_gravar_estado') { this.disco = args.estadoJson; return null; }
      if (comando === 'casca_sidechat_avisar' && this.entregarAviso) { setTimeout(this.entregarAviso, 0, args); return null; }
      if (comando === 'casca_sidechat_pedir' && args.acao === 'ocupado' && this.entregarPedido) { setTimeout(this.entregarPedido, 0, args); return null; }
      if (comando === 'casca_sidechat_estado') { this.aCaminho.push(args); return null; }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_estudo_ler') return this.estudo[args.nome] ?? null;
      if (comando === 'casca_estudo_gravar') { this.estudo[args.nome] = args.texto; return null; }
      if (comando === 'casca_conversa_ler') return this.conversas[args.nome] ?? null;
      if (comando === 'casca_conversa_gravar') { this.conversas[args.nome] = args.texto; return `/tmp/duas-janelas/conversations/${args.nome}`; }
      if (comando === 'casca_livre_diarios_listar') return [];
      if (this.tutor) {
        if (comando === 'casca_tutor_http') return this.tutor(args);
        if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
        if (comando === 'casca_tutor_pasta_conversa') return `/tmp/duas-janelas/pastas/${args.id}`;
        if (comando === 'casca_tutor_perfil' || comando === 'casca_legado_listar') return [];
        if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
        if (comando.startsWith('casca_lateral_')) {
          const mapa = new Map(Object.entries(this.estudo));
          const saida = await tratarComandoLateral(comando, args, {mapa});
          this.estudo = Object.fromEntries(mapa);
          return saida;
        }
        if (comando === 'casca_sidechat_pedir') {
          setTimeout(() => janela.escutas['casca-sidechat-resposta']({payload: {id: args.id, ok: true, valor: null}}), 0);
          return null;
        }
      }
      if (comando === 'verificar_atualizacao') return {disponivel: false, versao: null, notas: null, versaoAtual: '0.1.0'};
      return undefined;
    };
    Object.assign(globalThis, {
      __summaB7: {nucleos, ajudantes},
      window: globalThis,
      location: {search: '?tema=claro', href: 'tauri://localhost/casca.html'},
      __TAURI__: {event: {listen: async (/** @type {string} */ canal, /** @type {any} */ tratar) => {
        janela.escutas[canal] = tratar;
        return () => {};
      }}},
      __TAURI_INTERNALS__: {metadata: {currentWindow: {label: rotulo}}, invoke},
    });
    await import(`../casca-real/shim-boot.mjs?duas-${nome}`);
    const desk = globalThis.window.desk;
    /* O `invoke` é lido do global a cada chamada: cada janela usa o seu. */
    janela.desk = new Proxy(desk, {get: (alvo, chave) => (typeof alvo[chave] !== 'function' ? alvo[chave]
      : (/** @type {any[]} */ ...args) => janela.usar(() => alvo[chave](...args)))});
    this.janelas.push(janela);
    await janela.desk.init();
    assert.deepEqual(janela.recusados, [], `${rotulo} chamou comando negado ao abrir`);
    return janela;
  }
}

const contar = (/** @type {Janela} */ janela, /** @type {string} */ comando) =>
  janela.comandos.filter(([nome]) => nome === comando).length;

test('G6: a lateral não grava o estado; o que ela muda chega à principal', async () => {
  const mesa = new Mesa({courseId: 'curso-b1', chatWidth: 390});
  const principal = await mesa.abrir('principal', 'g6-principal');
  const lateral = await mesa.abrir('mesa-sidechat', 'g6-lateral');

  await principal.desk.save({chatWidth: 512, draft: 'escrito depois de soltar'});
  await lateral.desk.save({chatWidth: 300, draft: ''});
  assert.equal(mesa.salvo().chatWidth, 512, 'o save da lateral não troca o da principal');

  await lateral.desk.sidechatAlwaysOnTop(true);
  await mesa.entregar();
  assert.equal(mesa.salvo().sidechatAlwaysOnTop, true);
  assert.equal(mesa.salvo().chatWidth, 512);
  assert.equal(mesa.salvo().draft, 'escrito depois de soltar');

  await mesa.emitir('casca-sidechat-estado', {campo: 'conferirApp', valor: ESCOLHA});
  assert.deepEqual(mesa.salvo().conferirApp, ESCOLHA);
  await lateral.desk.captureDefault();
  await mesa.entregar();
  assert.equal(mesa.salvo().conferirApp, null);
  await mesa.emitir('casca-sidechat-estado', {campo: 'draft', valor: 'forjado'});
  assert.equal(mesa.salvo().draft, 'escrito depois de soltar', 'campo fora da lista não entra');

  assert.equal(contar(lateral, 'casca_gravar_estado'), 0);
  assert.equal(contar(lateral, 'casca_ggb_cache_gravar'), 0);
});

test('M6: com a lateral solta, só a principal salva e confirma o fechamento', async () => {
  const mesa = new Mesa({courseId: 'curso-b1'});
  const principal = await mesa.abrir('principal', 'm6-principal');
  const lateral = await mesa.abrir('mesa-sidechat', 'm6-lateral');
  /** @type {string[]} */
  const ordem = [];
  await principal.desk.onSaveFlush(async () => {
    await espera(10);
    ordem.push('principal salvou');
  });
  await mesa.emitir('casca-save-flush', undefined);
  assert.deepEqual(ordem, ['principal salvou']);
  assert.equal(contar(principal, 'casca_fechar_janela'), 1);
  assert.equal(contar(lateral, 'casca_fechar_janela'), 0);
  const passos = principal.comandos.map(([nome]) => nome);
  assert.ok(passos.includes('casca_flush_em_curso'), 'a página avisa o host que começou a salvar');
  assert.ok(passos.indexOf('casca_flush_em_curso') < passos.indexOf('casca_fechar_janela'));
});

test('B5: só a principal procura versão nova ao abrir', async () => {
  const mesa = new Mesa({courseId: 'curso-b1'});
  const principal = await mesa.abrir('principal', 'b5-principal');
  const lateral = await mesa.abrir('mesa-sidechat', 'b5-lateral');
  assert.equal(contar(principal, 'verificar_atualizacao'), 1);
  assert.equal(contar(lateral, 'verificar_atualizacao'), 0);
});

test('só a principal responde aos pedidos do Ambitus', async () => {
  const mesa = new Mesa({courseId: 'curso-b1'});
  const principal = await mesa.abrir('principal', 'ambitus-principal');
  const lateral = await mesa.abrir('mesa-sidechat', 'ambitus-lateral');
  await mesa.emitir('casca-ambitus-request', {id: 'a1', metodo: 'GET', caminho: '/x', host: '', token: '', contentType: '', corpoBase64: ''});
  assert.equal(contar(principal, 'casca_ambitus_responder'), 1);
  assert.equal(contar(lateral, 'casca_ambitus_responder'), 0);
});

test('B6 e B7: a lateral não grava o ciclo de estudo nem recupera promoções', async () => {
  const mesa = new Mesa({courseId: 'curso-b1'});
  const principal = await mesa.abrir('principal', 'b67-principal');
  const lateral = await mesa.abrir('mesa-sidechat', 'b67-lateral');
  await mesa.emitir('casca-estudo-ciclo', {kind: 'minimize'});
  await mesa.emitir('casca-estudo-ciclo', {kind: 'restore'});
  const ciclos = (/** @type {Janela} */ janela) => janela.comandos
    .filter(([nome, args]) => nome === 'casca_estudo_gravar' && args.nome === 'study-stats.json').length;
  assert.ok(ciclos(principal) > 0);
  assert.equal(ciclos(lateral), 0);
  assert.ok(contar(principal, 'casca_livre_diarios_listar') > 0);
  assert.equal(contar(lateral, 'casca_livre_diarios_listar'), 0);
});

/** O que a principal responde a um pedido da lateral. @param {Mesa} mesa @param {Janela} principal */
async function pedirAPrincipal(mesa, principal, /** @type {string} */ acao, /** @type {any} */ dados = null) {
  await mesa.emitir('casca-sidechat-pedido', {id: `t-${acao}`, acao, dados});
  const respostas = principal.comandos.filter(([nome, args]) => nome === 'casca_sidechat_responder' && args.id === `t-${acao}`);
  assert.equal(respostas.length, 1, `uma resposta para ${acao}`);
  return respostas[0][1];
}

test('mandar ao tutor: só a principal atende, e responde se escreveu', async () => {
  const mesa = new Mesa({courseId: 'curso-b1'});
  const principal = await mesa.abrir('principal', 'tutor-principal');
  const lateral = await mesa.abrir('mesa-sidechat', 'tutor-lateral');
  const original = ajudantes.mandarAoTutor;
  /** @type {string[]} */
  const escritos = [];
  ajudantes.mandarAoTutor = async (/** @type {string} */ texto) => { escritos.push(texto); return texto !== 'sem campo'; };
  try {
    assert.equal((await pedirAPrincipal(mesa, principal, 'tutor', {texto: 'oi'})).ok, true);
    assert.deepEqual(escritos, ['oi']);
    principal.comandos.length = 0;
    assert.equal((await pedirAPrincipal(mesa, principal, 'tutor', {texto: 'sem campo'})).ok, false);
    assert.equal(contar(lateral, 'casca_sidechat_responder'), 0);
  } finally { ajudantes.mandarAoTutor = original; }
});

test('trocar de matéria na principal leva a lateral solta junto, com o estado já no disco', async () => {
  const mesa = new Mesa({courseId: 'curso-b1', sidechatDetached: true});
  /** @type {Array<() => void>} */
  const aoTrocar = [];
  const alvo = /** @type {any} */ (globalThis);
  alvo.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn) => { if (tipo === 'desk-conversation-changed') aoTrocar.push(fn); };
  try {
    const principal = await mesa.abrir('principal', 'conversa-principal');
    const lateral = await mesa.abrir('mesa-sidechat', 'conversa-lateral');
    let recargas = 0;
    alvo.location.reload = () => { recargas += 1; };
    const avisos = () => principal.comandos.filter(([nome]) => nome === 'casca_sidechat_avisar').map(([, args]) => args);

    await principal.usar(() => aoTrocar.forEach((fn) => fn()));
    await lateral.usar(() => lateral.escutas['casca-sidechat-aviso']?.({payload: avisos().at(-1)}));
    assert.equal(recargas, 0, 'a mesma conversa não recarrega a lateral');

    await principal.desk.switchCourse('mesa-free');
    await principal.usar(() => aoTrocar.forEach((fn) => fn()));
    const aviso = avisos().at(-1);
    assert.equal(aviso.assunto, 'conversa');
    assert.equal(aviso.dados.courseId, 'mesa-free');
    const passos = principal.comandos.map(([nome]) => nome);
    assert.ok(passos.lastIndexOf('casca_gravar_estado') < passos.lastIndexOf('casca_sidechat_avisar'));
    assert.equal(mesa.salvo().courseId, 'mesa-free');
    await lateral.usar(() => lateral.escutas['casca-sidechat-aviso']({payload: aviso}));
    assert.equal(recargas, 1);
    assert.equal(contar(lateral, 'casca_sidechat_avisar'), 0);
  } finally { delete alvo.addEventListener; }
});

test('aviso, peça, guia e a volta da lateral solta agem na principal', async () => {
  const mesa = new Mesa({courseId: 'curso-b1'});
  const principal = await mesa.abrir('principal', 'acoes-principal');
  const alvo = /** @type {any} */ (globalThis);
  const {mostrarAviso, mostrarLateralSalvo} = ajudantes;
  /** @type {any[]} */
  const feitos = [];
  ajudantes.mostrarAviso = async (/** @type {string} */ texto) => { feitos.push(['aviso', texto]); };
  ajudantes.mostrarLateralSalvo = async (/** @type {any} */ carga) => { feitos.push(['relido', typeof carga?.id]); };
  alvo.dispatchEvent = (/** @type {any} */ evento) => { feitos.push([evento.type, evento.detail]); return true; };
  alvo.document = {
    createElement: () => ({dataset: {}, remove() {}, click() { feitos.push(['guia', this.dataset.openGuide]); }}),
    body: {append() {}},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  try {
    assert.equal((await pedirAPrincipal(mesa, principal, 'aviso', {texto: 'pronto'})).ok, true);
    await pedirAPrincipal(mesa, principal, 'peca', {pecaId: 'act-1', passo: 3});
    await pedirAPrincipal(mesa, principal, 'guia', {secao: 'lateral'});
    assert.deepEqual(feitos.splice(0), [['aviso', 'pronto'], ['quadro-goto-piece', {pecaId: 'act-1', passo: 3}], ['guia', 'lateral']]);

    await pedirAPrincipal(mesa, principal, 'voltar');
    assert.equal(contar(principal, 'casca_sidechat_fechar'), 1);
    await mesa.emitir('casca-sidechat-fechou', undefined);
    await principal.usar(() => espera());
    assert.deepEqual(feitos.splice(0), [['relido', 'string'], ['desk-sidechat-open', {behind: false}]], 'trazer de volta abre a aba');
    await mesa.emitir('casca-sidechat-fechou', undefined);
    await principal.usar(() => espera());
    assert.deepEqual(feitos, [['relido', 'string'], ['desk-sidechat-open', {behind: true}]], 'fechar pelo sistema deixa a aba atrás');
  } finally {
    Object.assign(ajudantes, {mostrarAviso, mostrarLateralSalvo});
    delete alvo.document;
    delete alvo.dispatchEvent;
  }
});

test('fechar a Mesa com a lateral solta a traz solta na próxima abertura', async () => {
  const alvo = /** @type {any} */ (globalThis);
  /** @type {Array<() => void>} */
  let prontos = [];
  alvo.addEventListener = (/** @type {string} */ tipo, /** @type {() => void} */ fn) => { if (tipo === 'desk-layout-ready') prontos.push(fn); };
  let painelAberto = false;
  alvo.document = {addEventListener() {}, querySelectorAll: () => [], querySelector: () => null};
  alvo.dispatchEvent = (/** @type {Event} */ evento) => { if (evento.type === 'desk-sidechat-close') painelAberto = false; return true; };
  try {
    const mesa = new Mesa({courseId: 'curso-b1', sidechatDetached: true});
    const principal = await mesa.abrir('principal', 'reabrir-1');
    await principal.usar(() => prontos.forEach((fn) => fn()));
    assert.equal(contar(principal, 'casca_sidechat_soltar'), 1);
    painelAberto = true;
    await principal.usar(() => prontos.forEach((fn) => fn()));
    assert.equal(painelAberto, false, 'trocar de matéria não deixa o chat nas duas janelas');
    assert.equal(contar(principal, 'casca_sidechat_soltar'), 1);
    await mesa.emitir('casca-save-flush', undefined);
    await mesa.emitir('casca-sidechat-fechou', undefined);
    assert.equal(mesa.salvo().sidechatDetached, true, 'fechar a Mesa não é trazer de volta');

    prontos = [];
    const outra = new Mesa({courseId: 'curso-b1', sidechatDetached: false});
    const semLateral = await outra.abrir('principal', 'reabrir-2');
    await semLateral.usar(() => prontos.forEach((fn) => fn()));
    assert.equal(contar(semLateral, 'casca_sidechat_soltar'), 0);
  } finally { delete alvo.addEventListener; delete alvo.document; delete alvo.dispatchEvent; }
});

/** O servidor do tutor, só com o que o chat lateral pede. @param {any} args */
function tutorFalso({metodo, rota}) {
  const caminho = String(rota).split('?')[0];
  if (caminho === '/api/mcp') return {status: 200, payload: {data: [{name: 'mesa', status: {status: 'connected'}}]}};
  if (caminho === '/api/model') {
    return {status: 200, payload: {data: ['m1', 'm2'].map((id) => ({id, providerID: 'opencode', name: id,
      capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 100000}}))}};
  }
  if (caminho === '/api/model/default') return {status: 200, payload: {data: {id: 'm1', providerID: 'opencode'}}};
  if (metodo === 'POST' && caminho === '/api/session') return {status: 200, payload: {data: {id: 'ses_teste'}}};
  if (caminho.endsWith('/prompt')) return {status: 200, payload: {data: {type: 'user', id: 'msg_u1', sessionID: 'ses_teste'}}};
  if (caminho.endsWith('/model')) return {status: 204, payload: null};
  return {status: 200, payload: {data: []}};
}

test('a abertura e as ações da lateral não chamam comando negado pela ACL', async () => {
  const mesa = new Mesa({courseId: 'curso-b1', sidechatDetached: true, conferirGlobal: true,
    modelDefault: {provider: 'opencode', id: 'm1'}});
  mesa.tutor = tutorFalso;
  const lateral = await mesa.abrir(LATERAL, 'acl-lateral');
  const {desk} = lateral;

  /* O que a página inteira pede ao subir escondida. */
  await desk.getConfig();
  await desk.languageGet();
  await desk.setKeymap([{id: 'check', combo: 'Mod+Shift+C'}]).catch(() => {});
  await desk.setUiScale(1);
  await desk.conferirGlobalGet();
  await desk.connect('acl');
  await desk.conversations();
  await desk.courseLibrary();
  await desk.activityList();
  await desk.studyNotesRead('/tmp/a.pdf').catch(() => {});
  await desk.save({draft: ''});
  await desk.traySave({images: [], pdfs: [], notebooks: []});
  await desk.pendingSave({items: [], held: false});
  await mesa.emitir('casca-menu-settings', undefined);

  /* As ações da pessoa no chat lateral. */
  const aberta = await desk.sidechatOpen({});
  const id = String(aberta.id);
  assert.match(id, /^sc-/);
  await desk.sidechatWarm({id});
  const envio = await desk.sidechatPrompt({id, text: 'por quê?', images: [{dataUrl: 'data:image/png;base64,iVBORw0KGgo='}]});
  assert.notEqual(envio?.sent, false, JSON.stringify(envio));
  const conversa = lateral.comandos.filter(([nome]) => nome === 'casca_mesa_mcp_registrar').at(-1)?.[1].pasta.split('/').pop();
  await mesa.emitir('casca-mesa-pedido', {id: 'p1', kind: 'card', cardKind: 'quiz', conversa,
    args: {pergunta: 'Quanto é 1 + 1?', opcoes: ['1', '2'], correta: 1}});
  assert.equal(contar(lateral, 'casca_mesa_responder'), 1, 'o cartão do turno da lateral é dela');
  await mesa.emitir('casca-tutor-sse', {type: 'session.text.ended', data: {sessionID: 'ses_teste', assistantMessageID: 'msg_a', text: 'porque sim'}});
  await mesa.emitir('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: 'ses_teste'}});
  const lida = await desk.sidechatRead({id});
  const cartao = lida.cards?.[0]?.id;
  await desk.sidechatCardAnswer({id, cardId: cartao, answer: 1}).catch(() => {});
  assert.match(String((await desk.sidechatSetModel({id, model: {provider: 'opencode', id: 'm2'}})).model), /m2/);
  await desk.sidechatContext({id, refs: []});
  await desk.sidechatSave({id, draft: 'rascunho'});
  await desk.sidechatAbort({id});
  await desk.sidechatOpen({fresh: true});
  await desk.sidechatAlwaysOnTop(true);
  await desk.captureReady().catch(() => {});
  await desk.captureDefault();
  await desk.opencodeStatus();
  await desk.readImage('/tmp/figura.png');
  await desk.openExternal('https://exemplo.com');

  assert.deepEqual(lateral.recusados, []);
  for (const comando of ['casca_menu_atualizar', 'casca_aparencia_janela', 'casca_config_aviso', 'casca_cadernos_limpar',
    'casca_conferir_global_definir', 'casca_tray_gravar', 'casca_fila_gravar']) {
    assert.equal(contar(lateral, comando), 0, `${comando} é da principal`);
  }
});

test('religar o tutor espera a resposta da conversa à parte solta, e tenta de novo quando ela acaba', async () => {
  const alvo = /** @type {any} */ (globalThis);
  /** @type {Array<() => void>} */
  const prontos = [];
  let livres = 0;
  alvo.addEventListener = (/** @type {string} */ tipo, /** @type {() => void} */ fn) => { if (tipo === 'desk-layout-ready') prontos.push(fn); };
  alvo.document = {addEventListener() {}, querySelectorAll: () => [], querySelector: () => null};
  alvo.dispatchEvent = (/** @type {Event} */ evento) => { if (evento.type === 'desk-tutor-livre') livres += 1; return true; };
  try {
    const mesa = new Mesa({courseId: 'curso-b1', sidechatDetached: true, modelDefault: {provider: 'opencode', id: 'm1'}});
    mesa.tutor = tutorFalso;
    const principal = await mesa.abrir('principal', 'religar-principal');
    await principal.usar(() => prontos.splice(0).forEach((fn) => fn()));
    assert.equal(contar(principal, 'casca_sidechat_soltar'), 1);
    delete alvo.document;
    const lateral = await mesa.abrir(LATERAL, 'religar-lateral');
    /* O Tauri entre as duas: o aviso chega à lateral, e o pedido dela, à principal. */
    let muda = false;
    mesa.entregarAviso = (/** @type {any} */ args) => {
      if (!muda) void lateral.usar(() => lateral.escutas['casca-sidechat-aviso']({payload: args}));
    };
    mesa.entregarPedido = (/** @type {any} */ args) => { void principal.usar(() => principal.escutas['casca-sidechat-pedido']({payload: args})); };

    await principal.desk.connect('religar');
    await lateral.desk.connect('religar');
    const {id} = await lateral.desk.sidechatOpen({});
    const envio = await lateral.desk.sidechatPrompt({id, text: 'por quê?'});
    assert.notEqual(envio?.sent, false, JSON.stringify(envio));

    assert.deepEqual(await principal.desk.languageRelink(), {relinked: false, busy: true});
    assert.equal(contar(principal, 'casca_tutor_parar'), 0, 'a resposta de lá não é cortada');
    assert.equal(livres, 0);

    await lateral.usar(() => lateral.escutas['casca-tutor-sse']({payload: {type: 'session.execution.succeeded', data: {sessionID: 'ses_teste'}}}));
    /* A espera corre num relógio da principal: o `invoke` do momento tem de ser o dela. */
    await principal.usar(async () => { for (let i = 0; i < 80 && !livres; i += 1) await espera(50); });
    assert.deepEqual(lateral.recusados, []);
    assert.equal(livres, 1, 'a principal fica sabendo que pode religar');

    muda = true;
    assert.deepEqual(await principal.desk.languageRelink(), {relinked: false, busy: true}, 'janela aberta que não responde conta como ocupada');
    muda = false;
    assert.deepEqual(await principal.desk.languageRelink(), {relinked: true});
    assert.equal(contar(principal, 'casca_tutor_parar'), 1);
    assert.equal(principal.comandos.filter(([nome, args]) => nome === 'casca_sidechat_avisar' && args.assunto === 'tutorReligado').length, 1);
  } finally { delete alvo.addEventListener; delete alvo.document; delete alvo.dispatchEvent; }
});
