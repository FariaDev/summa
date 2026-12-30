// @ts-check
/* A janela solta e a principal são duas páginas. Os pedidos da lateral passam
   aqui pelo caminho inteiro: clique, comando, execução na principal, resposta. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {instalarDeskFake, instalarDomRenderer, lerParagrafosDoHtml, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const documento = instalarDomRenderer();
/** @type {any[]} */
const salvos = [];
instalarDeskFake({save: async (/** @type {any} */ estado) => { salvos.push(estado); return null; }});
const campo = documento.getElementById('composer-field');
const avisos = documento.getElementById('toast');
/* O apoio esconde o `#toast` de quem não o testa; aqui ele conta. */
const buscar = documento.querySelector.bind(documento);
documento.querySelector = (/** @type {string} */ seletor) => (seletor === '#toast' ? avisos : buscar(seletor));
Object.assign(campo, {
  value: '', focos: 0, focus() { this.focos += 1; },
  setSelectionRange(/** @type {number} */ inicio, /** @type {number} */ fim) { this.selecao = [inicio, fim]; },
});

const {ajudantes} = await import('../casca-real/nucleos-casca.mjs');
const {aparenciaDaPagina, aplicarAparencia, atenderPedidosDaLateral, criarArbitroDeFerramentas, criarPedidosDaLateral, criarPerguntaDeOcupado, esconderForaDoPainel, ferramentaNaLateralSolta, marcarArrastoBarra, repassarAvisosDaLateral, tratarCliqueDaLateralSolta} = await import('../casca-real/lateral-solta-shim.mjs');

const {criarLateral} = await import('../casca-real/sidechat-shim.mjs');
const {tratarComandoLateral} = await import('./ajuda-loja-lateral.mjs');

const espera = (ms = 20) => new Promise((resolver) => setTimeout(resolver, ms));

/** Liga as duas pontas como o Rust faz. @param {Record<string, any> | null} acoes `null`: principal sem ouvinte */
function ligar(acoes, prazoMs = 200) {
  /** @type {Record<string, (carga: any) => void>} */
  const ouvintes = {};
  /** @type {string[]} */
  const registros = [];
  const escutar = (/** @type {string} */ canal, /** @type {any} */ tratar) => { ouvintes[canal] = tratar; };
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    const canal = comando === 'casca_sidechat_pedir' ? 'casca-sidechat-pedido' : 'casca-sidechat-resposta';
    ouvintes[canal]?.(structuredClone(args));
  };
  const registrarChamada = (/** @type {string} */ _canal, /** @type {string} */ texto) => { registros.push(texto); };
  if (acoes) atenderPedidosDaLateral({invoke, escutar, acoes, registrarChamada});
  return {pedir: criarPedidosDaLateral({invoke, escutar, prazoMs}), registros, registrarChamada};
}

/** Clique num botão que casa com os seletores dados. @param {Record<string, any>} casados */
function clique(casados) {
  const evento = {parado: false, target: {closest: (/** @type {string} */ seletor) => casados[seletor] ?? null},
    preventDefault() {}, stopPropagation() { evento.parado = true; }};
  return evento;
}
const cliqueNoTutor = (/** @type {string} */ texto) => clique({'.sidechat-to-main': {closest: () => ({_text: texto})}});

test('mandar ao tutor escreve no campo da principal, com citação, foco e aviso', async () => {
  campo.value = 'já escrito';
  const {pedir, registros, registrarChamada} = ligar({tutor: (/** @type {any} */ {texto}) => ajudantes.mandarAoTutor(texto)});
  const evento = cliqueNoTutor('linha 1\n\nlinha 2');
  tratarCliqueDaLateralSolta(evento, pedir, registrarChamada);
  /* A gravação do rascunho tem folga própria; num computador lento ela passa de 900 ms. */
  for (let i = 0; i < 100 && salvos.at(-1)?.draft !== campo.value; i += 1) await espera(50);
  assert.deepEqual(registros, []);
  assert.equal(evento.parado, true, 'o renderer da lateral não escreve no campo escondido dela');
  assert.equal(campo.value, 'já escrito\n\nDa conversa à parte:\n> linha 1\n>\n> linha 2\n\n');
  assert.equal(campo.focos, 1);
  assert.deepEqual(campo.selecao, [campo.value.length, campo.value.length]);
  assert.equal(avisos.textContent, 'A resposta está no rascunho do tutor, como citação. Revise e envie.');
  assert.equal(salvos.at(-1)?.draft, campo.value, 'a principal grava o rascunho');
});

test('sem a principal, ou com ela recusando, o pedido falha', async () => {
  await assert.rejects(ligar(null, 30).pedir('tutor', {texto: 'oi'}), /não respondeu/);
  await assert.rejects(ligar({tutor: () => false}).pedir('tutor', {texto: 'oi'}), /recusou/);
  await assert.rejects(ligar({tutor: () => { throw Error('x'); }}).pedir('tutor', {texto: 'oi'}), /recusou/);
  await assert.rejects(ligar({}).pedir('toString', null), /recusou/);
  assert.equal(await ligar({tutor: () => 'feito'}).pedir('tutor', {texto: 'oi'}), 'feito');
});

/** Uma página (principal ou solta) com o lateral real sobre o disco dado.
 * @param {Map<string, string>} mapa @param {Record<string, any>} [extras] */
function paginaComLateral(mapa, extras = {}) {
  const base = '/tmp/lateral-solta';
  return criarLateral({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa, base});
      if (comando === 'casca_conversa_ler') return mapa.get(`conversations/${args.nome}`) ?? null;
      if (comando === 'casca_conversa_gravar') { mapa.set(`conversations/${args.nome}`, args.texto); return `${base}/conversations/${args.nome}`; }
      return null;
    },
    tutorHttp: async () => ({status: 200, payload: {data: []}}),
    garantirTutor: async () => {}, tutorLigado: () => false,
    registrarReal() {}, registrarChamada() {}, stubNomeado: () => async () => ({}),
    dirCasca: () => base,
    sessaoPrincipal: () => ({id: 'ses_1', path: 'tutor/ses_1', courseId: 'curso-b1'}),
    historicoPrincipal: async () => [], estudoAtual: () => ({title: 'velho', xopp: ''}), estudoDesligado: () => false,
    nomeCurso: () => 'Cálculo', caminhosAutorizados: () => [], xoppPermitido: () => false,
    idioma: () => 'pt-BR', modeloPrincipal: () => null, tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}), definirSessaoCartaoForcada() {},
    lerLateralLegado: async () => ({mapping: {}, descriptors: {}}),
    ...extras,
  });
}

test('com a lateral solta, a principal não regrava a cópia velha e relê tudo na volta', async () => {
  /** @type {Map<string, string>} */
  const disco = new Map();
  const principal = paginaComLateral(disco);
  const {id} = await principal.metodos.sidechatOpen({refs: []});
  await principal.metodos.sidechatSave({id, draft: 'antes de soltar'});
  principal.ceder?.();

  const solta = paginaComLateral(disco);
  assert.equal((await solta.metodos.sidechatOpen({refs: []})).draft, 'antes de soltar');
  await solta.metodos.sidechatSave({id, draft: 'digitado na janela solta'});
  /* O reset do painel escondido, ao trocar de conversa na principal, salva o rascunho que ele tinha. */
  await principal.metodos.sidechatSave({id, draft: 'antes de soltar'}).catch(() => {});
  assert.equal((await paginaComLateral(disco).metodos.sidechatOpen({refs: []})).draft, 'digitado na janela solta');

  /* Trocar de matéria na principal reabre o painel dela; "Novo" lá criaria outro lateral e gravaria o índice velho. */
  const indice = () => JSON.stringify([...disco].filter(([nome]) => !nome.includes(id)));
  const antes = indice();
  await assert.rejects(principal.metodos.sidechatOpen({refs: [], fresh: true}), /janela solta/);
  assert.equal(indice(), antes);

  principal.retomar?.();
  assert.equal((await principal.metodos.sidechatOpen({refs: []})).draft, 'digitado na janela solta');
  await principal.metodos.sidechatSave({id, draft: 'de volta'});
  assert.equal((await paginaComLateral(disco).metodos.sidechatOpen({refs: []})).draft, 'de volta');
});

test('abrir e atualizar o contexto na janela solta copiam os PDFs e o estudo da principal de agora', async () => {
  /** @type {Map<string, string>} */
  const disco = new Map();
  const {S} = await import('../casca-real/src/state.mjs');
  const autorizados = ['/m/lista.pdf', '/m/novo.pdf'];
  const estudo = {title: 'Questão 1', xopp: ''};
  const principal = paginaComLateral(disco, {
    caminhosAutorizados: () => autorizados, estudoAtual: () => estudo, xoppPermitido: (/** @type {string} */ x) => x === '/m/c.xopp',
  });
  const {pedir} = ligar({contexto: async () => principal.contextoVivo(await ajudantes.pdfsAbertos())});
  const solta = paginaComLateral(disco, {contextoDaPrincipal: () => pedir('contexto')});
  const abertos = S.panels;
  try {
    S.panels = [{path: '/m/lista.pdf', page: 3}];
    const {id, context} = await solta.metodos.sidechatOpen({refs: []});
    assert.deepEqual(context.refs, [{path: '/m/lista.pdf', page: 3}]);

    S.panels = [{path: '/m/novo.pdf', page: 7}, {path: '/m/ruim.pdf', page: 1, failReason: 'x'}];
    Object.assign(estudo, {title: 'Questão 2', xopp: '/m/c.xopp'});
    const novo = await solta.metodos.sidechatContext({id, refs: [{path: '/m/lista.pdf', page: 3}]});
    assert.deepEqual(novo.context.refs, [{path: '/m/novo.pdf', page: 7}]);
    assert.deepEqual(novo.context.study, {title: 'Questão 2', xopp: '/m/c.xopp'});
  } finally { S.panels = abertos; }
});

test('sem resposta da principal, ou com ela em outra conversa, o contexto não é trocado', async () => {
  /** @type {Map<string, string>} */
  const disco = new Map();
  const {id} = await paginaComLateral(disco).metodos.sidechatOpen({refs: []});
  const {pedir} = ligar(null, 20);
  await assert.rejects(paginaComLateral(disco, {contextoDaPrincipal: () => pedir('contexto')}).metodos.sidechatContext({id}));
  const emOutra = async () => ({sessao: 'tutor/ses_2', refs: [], estudo: {title: 'Outra', xopp: ''}});
  await assert.rejects(paginaComLateral(disco, {contextoDaPrincipal: emOutra}).metodos.sidechatContext({id}));
  assert.equal((await paginaComLateral(disco).metodos.sidechatOpen({refs: []})).context.study.title, 'velho');
});

/** @param {Record<string, string>} atributos @param {string[]} classes */
function paginaComAparencia(atributos, classes) {
  const mapa = new Map(Object.entries(atributos));
  const conjunto = new Set(classes);
  return /** @type {any} */ ({
    mapa, conjunto,
    documentElement: {
      get attributes() { return [...mapa].map(([name, value]) => ({name, value})); },
      setAttribute: (/** @type {string} */ nome, /** @type {string} */ valor) => mapa.set(nome, valor),
      removeAttribute: (/** @type {string} */ nome) => mapa.delete(nome),
    },
    body: {classList: {
      contains: (/** @type {string} */ c) => conjunto.has(c),
      toggle: (/** @type {string} */ c, /** @type {boolean} */ liga) => { if (liga) conjunto.add(c); else conjunto.delete(c); },
    }},
  });
}

test('tema, acento, densidade e idioma da principal chegam à janela solta', () => {
  const principal = paginaComAparencia({lang: 'en', 'data-theme': 'dark', style: '--chat:400px'}, ['dense', 'chat-collapsed']);
  const solta = paginaComAparencia({lang: 'pt-BR', 'data-theme': 'light', 'data-accent': 'blue', style: 'x'}, ['no-goes-line', 'chat-full']);
  /** @type {string[]} */
  const idiomas = [];
  const aplicar = () => aplicarAparencia(solta, JSON.parse(JSON.stringify(aparenciaDaPagina(principal))), (novo) => {
    idiomas.push(novo);
    solta.mapa.set('lang', novo);
  });
  aplicar();
  assert.deepEqual(Object.fromEntries(solta.mapa), {lang: 'en', 'data-theme': 'dark', style: 'x'});
  assert.deepEqual([...solta.conjunto].sort(), ['chat-full', 'dense']);
  aplicar();
  assert.deepEqual(idiomas, ['en'], 'o idioma só troca quando muda');
});

test('na janela solta, "Como funciona", Trazer de volta e os avisos viram pedidos à principal', () => {
  /** @type {any[]} */
  const pedidos = [];
  const pedir = async (/** @type {string} */ acao, /** @type {any} */ dados) => { pedidos.push([acao, dados]); };
  const guia = clique({'#sidechat [data-open-guide]': {dataset: {openGuide: 'lateral'}}});
  const voltar = clique({'#sidechat-return': {}});
  const outro = clique({});
  for (const evento of [guia, voltar, outro]) tratarCliqueDaLateralSolta(evento, pedir, () => {});
  assert.deepEqual([guia.parado, voltar.parado, outro.parado], [true, true, false]);

  const original = globalThis.MutationObserver;
  /** @type {any} */
  let mudou;
  globalThis.MutationObserver = /** @type {any} */ (class { constructor(/** @type {any} */ fn) { mudou = fn; } observe() {} });
  try { repassarAvisosDaLateral(/** @type {any} */ ({}), pedir, () => {}); } finally { globalThis.MutationObserver = original; }
  mudou([{addedNodes: [{textContent: 'Contexto atualizado'}, {textContent: ' '}]}]);
  assert.deepEqual(pedidos, [['guia', {secao: 'lateral'}], ['voltar', undefined], ['aviso', {texto: 'Contexto atualizado'}]]);
});

test('com a janela solta, cada ferramenta do tutor é executada uma vez, na janela certa', async () => {
  /** @param {{minha?: boolean, daPrincipal?: boolean, muda?: boolean}} caso @param {any} pedido */
  const rodar = async ({minha = false, daPrincipal = false, muda = false}, pedido) => {
    /** @type {string[]} */
    const feitos = [];
    const arbitro = criarArbitroDeFerramentas({
      executar: () => feitos.push('principal'), lateralSolta: () => true, daPrincipal: () => daPrincipal, prazoMs: 40,
    });
    const {pedir, registrarChamada} = ligar({ferramenta: (/** @type {any} */ dados) => arbitro.decidir(dados) || !dados.assumir});
    arbitro.receber(pedido);
    if (!muda) {
      await ferramentaNaLateralSolta(pedido, {pedir, minha: () => minha, executar: () => feitos.push('lateral'), registrarChamada});
    }
    await espera(80);
    return feitos;
  };
  const quiz = {id: 'p1', kind: 'card', cardKind: 'quiz'};
  assert.deepEqual(await rodar({minha: true}, quiz), ['lateral']);
  assert.deepEqual(await rodar({minha: false}, quiz), ['principal']);
  assert.deepEqual(await rodar({minha: true, daPrincipal: true}, quiz), ['principal']);
  assert.deepEqual(await rodar({muda: true}, quiz), ['principal'], 'lateral que não responde não perde o cartão');
  assert.deepEqual(await rodar({minha: true}, {id: 'p2', kind: 'card', cardKind: 'note'}), ['principal']);
  assert.deepEqual(await rodar({minha: true}, {id: 'p3', kind: 'geogebra-run'}), ['principal']);
});

test('o turno de um lateral criado na janela solta não cai na conversa principal', async () => {
  const principal = paginaComLateral(new Map());
  await principal.metodos.sidechatOpen({refs: []});
  const daPrincipal = (/** @type {string} */ sessionID) => !principal.rotaSseQuadro({type: 'session.next.text.delta', data: {sessionID}});
  assert.equal(daPrincipal('ses_nova'), true);
  principal.ceder();
  assert.equal(daPrincipal('ses_nova'), false);
  assert.equal(daPrincipal('ses_1'), true);
  principal.retomar();
  assert.equal(daPrincipal('ses_nova'), true);
});

test('a janela solta mostra o painel e a prévia de imagem, e esconde o resto', () => {
  const no = (/** @type {string} */ id) => ({id, style: {display: ''}});
  const nos = ['main', 'sidechat', 'image-dialog', 'toast'].map(no);
  const painel = /** @type {any} */ (nos[1]);
  painel.parentElement = {children: nos};
  esconderForaDoPainel(painel);
  assert.deepEqual(nos.filter((n) => n.style.display === 'none').map((n) => n.id), ['main', 'toast']);
});

test('pintar a barra de novo não conta como mudança: a janela solta observa e ficaria presa', () => {
  const atributos = new Map();
  let gravacoes = 0;
  const barra = {hasAttribute: (/** @type {string} */ nome) => atributos.has(nome), setAttribute: (/** @type {string} */ nome, /** @type {string} */ valor) => { gravacoes += 1; atributos.set(nome, valor); }};
  const todos = documento.querySelectorAll;
  documento.querySelectorAll = () => [barra];
  try {
    marcarArrastoBarra();
    marcarArrastoBarra();
  } finally { documento.querySelectorAll = todos; }
  assert.equal(atributos.get('data-tauri-drag-region'), '');
  assert.equal(gravacoes, 1);
});

test('o painel que recebe uma resposta em curso mostra o que já chegou e o resto', async () => {
  lerParagrafosDoHtml();
  const painel = await import('../casca-real/src/sidechat/sidechat.mjs');
  /** @type {(carga: any) => void} */
  let emitir = () => {};
  painel.setSidechatBridge({onSidechatEvent: (/** @type {any} */ fn) => { emitir = fn; }});
  painel.mountSidechat(documento.body);
  const id = 'sc-00000000-0000-4000-8000-000000000001';
  painel.openSavedSidechat({id, engine: 'opencode', messages: [{role: 'user', content: [{type: 'text', text: 'e agora?'}]}], busy: true, live: 'começo da '});
  await espera(120);
  const mostrado = () => [...painel.sidechatElement().querySelectorAll('.sidechat-body')].at(-1).textContent;
  assert.match(mostrado(), /começo da/);
  emitir({id, event: {type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'resposta'}}});
  await espera(120);
  assert.match(mostrado(), /começo da resposta/);
});

test('fechar a janela solta sem resposta libera quem perguntou se ela está ocupada', async () => {
  let aberta = false, avisos = 0;
  const pergunta = criarPerguntaDeOcupado({avisar: () => { avisos += 1; }, lateralSolta: () => aberta, prazoMs: 30});
  assert.equal(await pergunta.perguntar(), false);
  assert.equal(avisos, 0, 'sem janela solta não pergunta');
  aberta = true;
  const espera = pergunta.perguntar();
  aberta = false;
  assert.equal(await espera, false);
});

test('a janela solta pode avisar e marcar o ícone: a resposta de lá também termina longe dos olhos', () => {
  const lateral = JSON.parse(readFileSync(new URL('../src-tauri/capabilities/comandos-lateral.json', import.meta.url), 'utf8'));
  assert.ok(lateral.permissions.includes('allow-casca-notificar'));
  assert.ok(lateral.permissions.includes('allow-casca-badge'));
});
