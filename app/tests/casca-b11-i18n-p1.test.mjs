// @ts-check
/* B.11 i18n P1 (REVISAO-B11-AREA-MENUS-I18N.md): sondas nomeadas dos itens
   P1-2 (payload do tutor devolve o guardado, inclusive 'follow', com
   `chosen`), P1-3 (relink real da ponte ociosa; ocupado devolve
   {relinked:false, busy:true} como o renderer lê), P1-5 (títulos dos
   diálogos de arquivo do catálogo ou sem título) e P1-6 (confirmações
   nativas de chave do catálogo `freeModels.*Native.*` + Cancelar, nos
   dois idiomas). Inclui P2-7 (texto do erro de idioma inválido, no mesmo
   validador do P1-2) e P2-12 (diálogo de chave único + rechecagem da
   chave mostrada, nas mesmas duas ações do P1-6). Fakes nomeados para
   todo I/O externo; o oráculo dos textos é o catálogo do porte
   (casca-real/src/locales/, byte-fiel à 1.5.3). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';
import {criarMetodosProvedores} from '../casca-real/provedores-shim.mjs';
import * as apoioI18nP1 from '../casca-real/apoio-shim.mjs';

const catalogoEnI18nP1 = JSON.parse(readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8'));
const catalogoPtI18nP1 = JSON.parse(readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));

/** Texto do catálogo do porte com {arg} interpolado (o `t()` fiel). @param {'en' | 'pt-BR'} lingua @param {string} chave @param {Record<string, string>} [args] @returns {string} */
function textoDoCatalogoI18nP1(lingua, chave, args = {}) {
  const catalogo = lingua === 'en' ? catalogoEnI18nP1 : catalogoPtI18nP1;
  const bruto = catalogo[chave];
  assert.equal(typeof bruto, 'string', `chave ${chave} existe no catálogo ${lingua}`);
  return Object.entries(args).reduce((texto, [nome, valor]) => texto.split(`{${nome}}`).join(valor), bruto);
}

/* ---- Fábrica de config com fakes nomeados (P1-2, P1-3, P1-5, P2-7) ---- */

/**
 * @param {{estado?: Record<string, any>, sistema?: string, tutorLigado?: boolean, relinkTutor?: () => Promise<{relinked: boolean, busy?: boolean}>}} [opcoes]
 */
function montarFabricaI18nP1(opcoes = {}) {
  let estado = {...(opcoes.estado || {})};
  /** @type {Array<{tipo: string, titulo: unknown, campo?: unknown}>} */
  const escolhasRegistradas = [];
  let chamadasRelink = 0;
  const relinkTutorFake = opcoes.relinkTutor || (async () => ({relinked: true}));
  const deps = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_escolher') {
        escolhasRegistradas.push({tipo: args.tipo, titulo: args.titulo, campo: args.campo});
        return {caminho: '/tmp/sintetico/escolhido', nativo: true};
      }
      if (comando === 'casca_primeira_resolver') return {folder: args.paths[0], pdfs: []};
      if (comando === 'casca_config_ler') return {existe: false, config: null, vault_existe: false};
      return undefined;
    },
    registrarReal: () => {}, registrarChamada: () => {},
    dirCasca: () => '/tmp/casca-i18n-p1',
    lerConfigCasca: async () => ({virgem: true, dir: '/tmp/casca-i18n-p1'}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    idiomaAtual: () => estado.uiLanguage === 'en' ? 'en' : 'pt-BR',
    definirIdioma: (/** @type {string} */ novo) => { estado.uiLanguage = novo; },
    idiomaSistema: () => opcoes.sistema || 'en-US',
    tutorLigado: () => opcoes.tutorLigado === true,
    relinkTutor: async () => { chamadasRelink += 1; return relinkTutorFake(); },
    dadosLegados: async (/** @type {any} */ salvo) => ({needsSetup: false, courseId: 'curso-b1', courses: [{id: 'curso-b1'}], state: salvo, config: {}}),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
  };
  return {
    metodos: criarMetodosConfig(deps).metodos,
    escolhasRegistradas,
    estadoDe: () => estado,
    chamadasRelinkDe: () => chamadasRelink,
  };
}

test('P1-2 sonda: virgem devolve tutor follow guardado (en e pt-BR), não o resolvido', async () => {
  const en = montarFabricaI18nP1({sistema: 'en-US'});
  assert.deepEqual(await en.metodos.languageGet(), {ui: 'en', tutor: 'follow', chosen: false});
  const pt = montarFabricaI18nP1({sistema: 'pt-BR'});
  assert.deepEqual(await pt.metodos.languageGet(), {ui: 'pt-BR', tutor: 'follow', chosen: false});
});

test('P1-2 sonda: tutor explícito volta como guardado; voltar a follow restaura follow', async () => {
  const f = montarFabricaI18nP1({sistema: 'pt-BR', estado: {uiLanguage: 'pt-BR', tutorLanguage: 'en'}});
  assert.deepEqual(await f.metodos.languageGet(), {ui: 'pt-BR', tutor: 'en', chosen: true});
  assert.deepEqual(await f.metodos.languageSet({tutor: 'follow'}), {ui: 'pt-BR', tutor: 'follow', chosen: true});
  assert.equal(f.estadoDe().tutorLanguage, 'follow');
});

test('P1-2 sonda: languageSet de ui devolve ui, tutor guardado e chosen', async () => {
  const f = montarFabricaI18nP1({sistema: 'pt-BR'});
  assert.deepEqual(await f.metodos.languageSet({ui: 'en'}), {ui: 'en', tutor: 'follow', chosen: true});
  assert.deepEqual(await f.metodos.languageGet(), {ui: 'en', tutor: 'follow', chosen: true});
});

test('P2-7 sonda: erro de idioma inválido sai com o texto fiel (valor JSON + formatos)', async () => {
  const f = montarFabricaI18nP1({});
  await assert.rejects(
    () => f.metodos.languageSet({ui: 'fr'}),
    (erro) => erro instanceof Error && erro.message === 'Idioma da interface "fr" desconhecido; esperado "pt-BR" ou "en".',
  );
  await assert.rejects(
    () => f.metodos.languageSet({tutor: 'de'}),
    (erro) => erro instanceof Error && erro.message === 'Idioma do tutor "de" desconhecido; esperado "follow", "pt-BR" ou "en".',
  );
});

test('P1-3 sonda: languageRelink ocupado devolve busy do renderer, ocioso religa, desligado não chama', async () => {
  const ocupado = montarFabricaI18nP1({tutorLigado: true, relinkTutor: async () => ({relinked: false, busy: true})});
  assert.deepEqual(await ocupado.metodos.languageRelink(), {relinked: false, busy: true});
  const ocioso = montarFabricaI18nP1({tutorLigado: true, relinkTutor: async () => ({relinked: true})});
  assert.deepEqual(await ocioso.metodos.languageRelink(), {relinked: true});
  const desligado = montarFabricaI18nP1({tutorLigado: false});
  assert.deepEqual(await desligado.metodos.languageRelink(), {relinked: false});
  assert.equal(desligado.chamadasRelinkDe(), 0, 'sem tutor ligado, a ponte nem é consultada');
});

/* ---- Religador da ponte (P1-3): a decisão fiel de tutor-relink.cjs ---- */

/**
 * @param {{ligada: boolean, ocupada: boolean}} ponte
 */
function montarReligadorI18nP1(ponte) {
  /** @type {string[]} */
  const ordem = [];
  const religar = apoioI18nP1.criarReligadorPonteTutor;
  assert.equal(typeof religar, 'function', 'apoio-shim exporta criarReligadorPonteTutor');
  const relinkTutor = religar({
    ponteSubida: () => ponte.ligada,
    tutorOcupado: () => ponte.ocupada,
    gravarEstado: async () => { ordem.push('gravar'); },
    pararPonte: async () => { ordem.push('parar'); },
  });
  return {relinkTutor, ordem};
}

test('P1-3 sonda: sem ponte não religa; ocupada avisa busy sem gravar nem parar; ociosa grava e para', async () => {
  const semPonte = montarReligadorI18nP1({ligada: false, ocupada: false});
  assert.deepEqual(await semPonte.relinkTutor(), {relinked: false});
  assert.deepEqual(semPonte.ordem, []);
  const ocupada = montarReligadorI18nP1({ligada: true, ocupada: true});
  assert.deepEqual(await ocupada.relinkTutor(), {relinked: false, busy: true});
  assert.deepEqual(ocupada.ordem, [], 'ocupado: o turno em curso nunca é derrubado');
  const ociosa = montarReligadorI18nP1({ligada: true, ocupada: false});
  assert.deepEqual(await ociosa.relinkTutor(), {relinked: true});
  assert.deepEqual(ociosa.ordem, ['gravar', 'parar'], 'persiste o idioma novo antes de derrubar a ponte');
});

/* ---- Títulos dos diálogos da fábrica de config (P1-5) ---- */

test('P1-5 sonda: pasta e xopp abrem sem título (default do SO), como na fiel', async () => {
  const f = montarFabricaI18nP1({sistema: 'en-US'});
  await f.metodos.firstRunPickDataFolder();
  await f.metodos.firstRunResolvePickedFolder();
  await f.metodos.pickFolder();
  await f.metodos.pickXopp();
  assert.deepEqual(f.escolhasRegistradas.map((e) => [e.tipo, e.titulo]), [
    ['pasta', ''], ['pasta', ''], ['pasta', ''], ['xopp', ''],
  ]);
  assert.equal(f.escolhasRegistradas[0].campo, 'primeira', 'firstRunPickDataFolder entrega ao host com campo primeira');
  assert.equal(f.escolhasRegistradas[1].campo, undefined, 'resolve-picked-folder não é o picker da pasta de dados');
});

test('P1-5 sonda: executável usa o título do catálogo no idioma da interface (EN e PT)', async () => {
  const en = montarFabricaI18nP1({sistema: 'pt-BR', estado: {uiLanguage: 'en'}});
  await en.metodos.pickExecutable('xournal');
  await en.metodos.pickExecutable('opencode');
  assert.deepEqual(en.escolhasRegistradas.map((e) => e.titulo), [
    textoDoCatalogoI18nP1('en', 'settings.pickExecutable.xournal'),
    textoDoCatalogoI18nP1('en', 'settings.pickExecutable.opencode'),
  ]);
  const pt = montarFabricaI18nP1({sistema: 'en-US', estado: {uiLanguage: 'pt-BR'}});
  await pt.metodos.pickExecutable('xournal');
  await pt.metodos.pickExecutable('opencode');
  assert.deepEqual(pt.escolhasRegistradas.map((e) => e.titulo), [
    textoDoCatalogoI18nP1('pt-BR', 'settings.pickExecutable.xournal'),
    textoDoCatalogoI18nP1('pt-BR', 'settings.pickExecutable.opencode'),
  ]);
});

/* ---- Confirmações de chave (P1-6) e guarda/rechecagem (P2-12) ---- */

/**
 * @param {{idioma?: string, confirmar?: any, mascarasStatus?: string[], falharRemocao?: boolean}} [opcoes]
 */
function montarProvedoresI18nP1(opcoes = {}) {
  /** @type {Array<{titulo: string, mensagem: string, confirmar: string, cancelar?: string}>} */
  const pedidosConfirmacao = [];
  /** @type {string[]} */
  const comandosCofre = [];
  const mascaras = [...(opcoes.mascarasStatus || ['sk-••••wxyz'])];
  let estado = {opencodeModel: 'modelo-pago'};
  const confirmarFake = opcoes.confirmar || (async () => true);
  const deps = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_cofre_status') {
        const masked = mascaras.length > 1 ? (mascaras.shift() || '') : (mascaras[0] || '••••');
        return {saved: true, readable: true, masked};
      }
      if (comando === 'casca_cofre_apagar') {
        comandosCofre.push(comando);
        if (opcoes.falharRemocao) throw Error('cofre bloqueado');
        return true;
      }
      if (comando === 'casca_auth_info') return {exists: true, display: '~/.local/share/opencode/auth.json'};
      if (comando === 'casca_auth_usar') { comandosCofre.push(comando); return {ok: true, masked: 'sk-••••wxyz'}; }
      if (comando === 'casca_opencode_detectado') return '';
      void args;
      return undefined;
    },
    registrarReal: () => {}, registrarChamada: () => {},
    tutorLigado: () => false,
    tutorHttp: async () => ({status: 200, payload: {data: []}}),
    tutorBinario: () => '',
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    relinkTutor: async () => ({relinked: true}),
    confirmar: async (/** @type {any} */ pedido) => { pedidosConfirmacao.push(pedido); return confirmarFake(pedido); },
    binarioConfigurado: () => '',
    idioma: () => opcoes.idioma || 'en',
  };
  return {metodos: criarMetodosProvedores(deps), pedidosConfirmacao, comandosCofre, estadoDe: () => estado};
}

/** @param {'en' | 'pt-BR'} lingua o pedido esperado da remoção, montado do catálogo */
function pedidoRemocaoEsperadoI18nP1(lingua) {
  return {
    titulo: textoDoCatalogoI18nP1(lingua, 'freeModels.removeNative.title'),
    mensagem: textoDoCatalogoI18nP1(lingua, 'freeModels.removeNative.detail', {masked: '••••••••'}),
    confirmar: textoDoCatalogoI18nP1(lingua, 'freeModels.removeNative.confirm'),
    cancelar: textoDoCatalogoI18nP1(lingua, 'common.cancel'),
  };
}

/** @param {'en' | 'pt-BR'} lingua o pedido esperado do uso do auth.json, montado do catálogo */
function pedidoUsoArquivoEsperadoI18nP1(lingua) {
  return {
    titulo: textoDoCatalogoI18nP1(lingua, 'freeModels.useFileNative.title'),
    mensagem: textoDoCatalogoI18nP1(lingua, 'freeModels.useFileNative.detail', {file: '~/.local/share/opencode/auth.json'}),
    confirmar: textoDoCatalogoI18nP1(lingua, 'freeModels.useFileNative.confirm'),
    cancelar: textoDoCatalogoI18nP1(lingua, 'common.cancel'),
  };
}

test('P1-6 sonda: remover a chave pede pelo catálogo EN e PT, com Cancelar localizado', async () => {
  for (const lingua of ['en', 'pt-BR']) {
    const f = montarProvedoresI18nP1({idioma: lingua});
    const resultado = await f.metodos.opencodeKeyRemove();
    assert.deepEqual(f.pedidosConfirmacao, [pedidoRemocaoEsperadoI18nP1(lingua)], `pedido ${lingua}`);
    assert.equal(resultado.ok, true, `remoção ${lingua}`);
    assert.deepEqual(f.comandosCofre, ['casca_cofre_apagar']);
  }
});

test('remover chave não altera o modelo nem sinaliza sucesso quando o cofre recusa', async () => {
  const f = montarProvedoresI18nP1({falharRemocao: true});
  assert.deepEqual(await f.metodos.opencodeKeyRemove(), {ok: false, outcome: 'vault', message: 'err.opencode.keyUnreadable'});
  assert.equal(f.estadoDe().opencodeModel, 'modelo-pago');
  assert.deepEqual(f.comandosCofre, ['casca_cofre_apagar']);
});

test('P1-6 sonda: usar a chave do arquivo pede pelo catálogo EN e PT, com Cancelar localizado', async () => {
  for (const lingua of ['en', 'pt-BR']) {
    const f = montarProvedoresI18nP1({idioma: lingua});
    const resultado = await f.metodos.opencodeAuthFileUse();
    assert.deepEqual(f.pedidosConfirmacao, [pedidoUsoArquivoEsperadoI18nP1(lingua)], `pedido ${lingua}`);
    assert.equal(resultado.ok, true, `uso do arquivo ${lingua}`);
    assert.deepEqual(f.comandosCofre, ['casca_auth_usar']);
  }
});

test('P1-6 sonda: recusar na confirmação não toca o cofre nem o auth.json', async () => {
  const recusado = montarProvedoresI18nP1({idioma: 'en', confirmar: async () => false});
  assert.deepEqual(await recusado.metodos.opencodeKeyRemove(), {ok: false, outcome: 'cancelled', message: 'freeModels.cancelled'});
  assert.deepEqual(recusado.comandosCofre, []);
  const recusadoUso = montarProvedoresI18nP1({idioma: 'pt-BR', confirmar: async () => false});
  assert.deepEqual(await recusadoUso.metodos.opencodeAuthFileUse(), {ok: false, outcome: 'cancelled', message: 'freeModels.cancelled'});
  assert.deepEqual(recusadoUso.comandosCofre, []);
});

test('P2-12 sonda: chave trocada entre mostrar e confirmar recusa a remoção (rechecagem)', async () => {
  const f = montarProvedoresI18nP1({idioma: 'en', mascarasStatus: ['sk-••••aaaa', 'sk-••••bbbb']});
  const resultado = await f.metodos.opencodeKeyRemove();
  assert.deepEqual(resultado, {ok: false, outcome: 'cancelled', message: 'freeModels.cancelled'});
  assert.deepEqual(f.comandosCofre, [], 'a chave nova nunca é apagada pela confirmação antiga');
});

test('P2-12 sonda: segunda confirmação concorrente volta cancelada sem abrir outro diálogo', async () => {
  /** @type {(valor: boolean) => void} */
  let resolverPrimeira = () => {};
  const primeiraAberta = new Promise((resolver) => { resolverPrimeira = resolver; });
  const f = montarProvedoresI18nP1({idioma: 'en', confirmar: async () => primeiraAberta});
  const primeira = f.metodos.opencodeKeyRemove();
  for (let tentativa = 0; tentativa < 50 && f.pedidosConfirmacao.length === 0; tentativa++) {
    await new Promise((resolver) => setTimeout(resolver, 5));
  }
  assert.equal(f.pedidosConfirmacao.length, 1, 'primeiro diálogo aberto');
  const segundaPromessa = f.metodos.opencodeKeyRemove();
  const segunda = await Promise.race([
    segundaPromessa,
    new Promise((resolver) => setTimeout(() => resolver('pendente'), 150)),
  ]);
  assert.deepEqual(segunda, {ok: false, outcome: 'cancelled', message: 'freeModels.cancelled'});
  assert.equal(f.pedidosConfirmacao.length, 1, 'nenhum segundo diálogo enquanto o primeiro está aberto');
  resolverPrimeira(true);
  assert.equal((await primeira).ok, true);
  assert.deepEqual(f.comandosCofre, ['casca_cofre_apagar'], 'só a primeira apaga');
});

/* ---- Integração pelo shim-boot real (fiação): invoke fake nomeado ---- */

const comandosInvokeI18nP1 = [];
/** @param {string} comando @returns {Array<Record<string, any>>} args registrados do comando */
function argsDoComandoI18nP1(comando) {
  return comandosInvokeI18nP1.filter(([nome]) => nome === comando).map(([, args]) => args || {});
}
const pdfSinteticoB64I18nP1 = Buffer.from('%PDF-1.4\n% sonda sintética i18n p1\n').toString('base64');

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'en-US', languages: ['en-US'], platform: 'MacIntel'}, configurable: true});
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosInvokeI18nP1.push([comando, args]);
    if (comando === 'casca_config') return {dir: '/tmp/casca-i18n-p1', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: 'opencode-fake', capturarDisponivel: false};
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:9';
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-i18n-p1/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_config_ler') return {existe: false, config: null, vault_existe: false};
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'casca_escolher') return {caminho: '/tmp/sintetico/documento.pdf', nativo: true};
    if (comando === 'ler_pdf') return pdfSinteticoB64I18nP1;
    if (comando === 'casca_free_material_gravar') return {path: '/tmp/sintetico/documento.pdf', bytes: 33};
    if (comando === 'casca_confirmar') return true;
    if (comando === 'casca_cofre_status') return {saved: true, readable: true, masked: 'sk-••••wxyz'};
    if (comando === 'casca_cofre_apagar') return true;
    if (comando === 'casca_tutor_http') {
      if (args?.metodo === 'POST' && args?.rota === '/api/session') {
        let pedido = {};
        try { pedido = args.corpo ? JSON.parse(args.corpo) : {}; } catch { pedido = {}; }
        return {status: 200, payload: {data: {id: pedido.id || 'ses_i18n_1'}}};
      }
      return {status: 200, payload: {data: []}};
    }
    return undefined;
  },
};
await import('../casca-real/shim-boot.mjs');
const deskI18nP1 = globalThis.window.desk;

test('P1-3 sonda de fiação: com a ponte subida e ociosa, languageRelink grava e para o tutor de verdade', async () => {
  const antes = await deskI18nP1.languageRelink();
  assert.deepEqual(antes, {relinked: false}, 'sem ponte ainda: nada a religar');
  assert.equal(argsDoComandoI18nP1('casca_tutor_parar').length, 0);
  await deskI18nP1.newSession().catch(() => null);
  assert.ok(argsDoComandoI18nP1('casca_tutor_subir').length >= 1, 'a ponte subiu pela sessão nova');
  assert.deepEqual(await deskI18nP1.languageRelink(), {relinked: true});
  const ordemComandos = comandosInvokeI18nP1.map(([nome]) => nome);
  assert.equal(argsDoComandoI18nP1('casca_tutor_parar').length, 1, 'a ponte ociosa foi derrubada');
  const indiceGravar = ordemComandos.lastIndexOf('casca_gravar_estado');
  const indiceParar = ordemComandos.lastIndexOf('casca_tutor_parar');
  assert.ok(indiceGravar >= 0 && indiceGravar < indiceParar, 'o estado novo foi gravado antes da parada');
});

test('P1-5 sonda de fiação: picker do PDF do chat abre sem título (fiel não tem diálogo aí)', async () => {
  await deskI18nP1.attachChatPDF({name: 'documento.pdf', type: 'application/pdf'}).catch(() => null);
  const escolhas = argsDoComandoI18nP1('casca_escolher').filter((args) => args.tipo === 'pdf');
  assert.ok(escolhas.length >= 1, 'o picker do chat abriu');
  assert.equal(escolhas[0].titulo, '');
});

test('P1-5 sonda de fiação: PDF da Livre usa o título do catálogo no idioma da casca', async () => {
  await deskI18nP1.switchCourse('mesa-free').catch(() => null);
  await deskI18nP1.freeOpenPdf().catch(() => null);
  const escolhas = argsDoComandoI18nP1('casca_escolher').filter((args) => args.tipo === 'pdf');
  assert.ok(escolhas.length >= 1, 'o picker da Livre abriu');
  assert.equal(escolhas.at(-1).titulo, textoDoCatalogoI18nP1('en', 'free.dialog.openPdf'));
});

test('P1-6 sonda de fiação: confirmar repassa textos e Cancelar do catálogo; bool do Rust confirma', async () => {
  const resultado = await deskI18nP1.opencodeKeyRemove();
  const confirmacoes = argsDoComandoI18nP1('casca_confirmar');
  assert.equal(confirmacoes.length, 1);
  assert.deepEqual(confirmacoes[0], {
    titulo: textoDoCatalogoI18nP1('en', 'freeModels.removeNative.title'),
    mensagem: textoDoCatalogoI18nP1('en', 'freeModels.removeNative.detail', {masked: '••••••••'}),
    confirmar: textoDoCatalogoI18nP1('en', 'freeModels.removeNative.confirm'),
    cancelar: textoDoCatalogoI18nP1('en', 'common.cancel'),
  });
  assert.equal(resultado.ok, true, 'o bool true do comando Rust confirma (não só {confirmado})');
  assert.equal(argsDoComandoI18nP1('casca_cofre_apagar').length, 1);
});
