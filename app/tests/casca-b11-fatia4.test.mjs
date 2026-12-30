// B.11 fatia 4 (B9#3): a barra própria no Windows/Linux pelo shim —
// palpite síncrono por plataforma, `titleBarOverlay`/`titleBarMenu`
// fiéis sobre os comandos `casca_barra_*` e o modo confirmado pelo Rust.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {palpiteModoBarra} from '../casca-real/apoio-shim.mjs';

test('B9#3: sincronizar o overlay conserva só o botão do renderer, se presente', () => {
  const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  const funcao = (nome) => {
    const trecho = shim.match(new RegExp(`function ${nome}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
    assert.ok(trecho, `função ${nome} não encontrada`);
    return trecho[0];
  };
  const ligar = new Function('document', `
    const rotulosBarraPropria = () => ({menu: 'Menu'});
    ${funcao('garantirBotaoMenuBarra')}
    ${funcao('aplicarOverlayCaption')}
    let overlayCaptionAtual = {};
    return {garantirBotaoMenuBarra, aplicarOverlayCaption};
  `);
  for (const rendererInstala of [true, false]) {
    const botoes = [];
    const doc = {
      querySelector: seletor => ({
        '#app-menu-button': botoes[0],
        '#app-menu-button[data-shim-menu]': botoes.find(botao => botao.fallback),
        'header .header-nav': {prepend: botao => botoes.unshift(botao)},
      })[seletor],
      createElement: () => ({
        setAttribute(nome) { if (nome === 'data-shim-menu') this.fallback = true; },
        addEventListener() {},
        remove() { botoes.splice(botoes.indexOf(this), 1); },
      }),
    };
    const {garantirBotaoMenuBarra, aplicarOverlayCaption} = ligar(doc);
    garantirBotaoMenuBarra();
    const fallback = botoes[0];
    const fiel = {id: 'app-menu-button'};
    if (rendererInstala) botoes.unshift(fiel);
    aplicarOverlayCaption({color: '#ffffff', symbolColor: '#161616', height: 43});
    assert.deepEqual(botoes, [rendererInstala ? fiel : fallback]);
  }
});

test('B9#3: os gestos nativos da faixa são permitidos só na janela principal', () => {
  const acl = JSON.parse(readFileSync(new URL('../src-tauri/capabilities/barra-titulo.json', import.meta.url), 'utf8'));
  assert.deepEqual(acl.windows, ['principal']);
  assert.deepEqual(acl.platforms, ['linux', 'macOS', 'windows']);
  assert.deepEqual(acl.permissions, [
    'core:window:allow-start-dragging',
    'core:window:allow-internal-toggle-maximize',
  ]);
  assert.equal(acl.remote, undefined);
});

test('B9#3: o assistente desativa a Mesa, mas o botão de fechar continua acessível', () => {
  const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  const setup = readFileSync(new URL('../casca-real/src/setup/first-run.mjs', import.meta.url), 'utf8');
  const instalar = shim.match(/function instalarBotoesCaption\(\) \{[\s\S]*?\n\}/)?.[0];
  const bench = setup.match(/function bench\(on\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(instalar && bench);
  const mesa = {id: 'mesa', inert: false};
  const chamadas = [];
  const notificacoes = [];
  const filhos = [mesa, {id: 'setup', inert: false}];
  const doc = {
    body: {children: filhos, appendChild: el => filhos.push(el)},
    querySelector: () => null,
    createElement: () => ({
      inert: false, style: {}, children: [],
      appendChild(el) { this.children.push(el); },
      setAttribute() {},
      addEventListener(_, ouvinte) { this.clicar = ouvinte; },
    }),
  };
  const acoplar = new Function('document', 'notificacoes', 'invoke', `
    class MutationObserver {
      constructor(callback) { this.callback = callback; }
      observe(target, options) { notificacoes.push({target, options, callback: this.callback}); }
    }
    const rotulosBarraPropria = () => ({});
    const aplicarOverlayCaption = () => {};
    const plataformaAtual = () => 'win32';
    const reservaOverlayBarra = () => 138;
    let benched = [];
    ${instalar}
    ${bench}
    return {instalarBotoesCaption, bench};
  `);
  const {instalarBotoesCaption, bench: benchFiel} = acoplar(doc, notificacoes, async (...args) => {
    chamadas.push(args);
  });
  assert.equal(instalarBotoesCaption(), true);
  const caption = filhos.at(-1);
  benchFiel(true);
  for (const {target, options, callback} of notificacoes) {
    if (target === caption && options.attributeFilter.includes('inert')) callback();
  }
  assert.equal(mesa.inert, true);
  assert.equal(caption.inert, false);
  caption.children.at(-1).clicar();
  assert.deepEqual(chamadas, [['casca_janela_controle', {acao: 'fechar'}]]);
});

test('palpite de barra: Mac é system, Windows e Linux são overlay', () => {
  assert.equal(palpiteModoBarra('MacIntel'), 'system');
  assert.equal(palpiteModoBarra('MacPPC'), 'system');
  assert.equal(palpiteModoBarra('Win32'), 'overlay');
  assert.equal(palpiteModoBarra('Linux x86_64'), 'overlay');
  assert.equal(palpiteModoBarra('Linux aarch64'), 'overlay');
  assert.equal(palpiteModoBarra(''), 'system');
  assert.equal(palpiteModoBarra(/** @type {any} */ (undefined)), 'system');
});

test('shim: titleBarMode inicial existe e overlay/menu chamam o Rust fiel', async () => {
  const chamadas = [];
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (comando, args) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_barra_overlay') return {ok: true};
      if (comando === 'casca_barra_menu') return {ok: true};
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?b11fatia4');
  const desk = globalThis.window.desk;
  // Sem navigator.platform o palpite é o system (o Mac), nunca um stub.
  assert.equal(desk.titleBarMode, 'system');
  assert.equal(typeof desk.titleBarOverlay, 'function');
  assert.equal(typeof desk.titleBarMenu, 'function');

  const overlay = await desk.titleBarOverlay({color: '#191919', symbolColor: '#eeeeee', height: 43});
  assert.deepEqual(overlay, {ok: true});
  assert.deepEqual(
    chamadas.find(([comando]) => comando === 'casca_barra_overlay')?.[1],
    {color: '#191919', symbolColor: '#eeeeee', height: 43},
  );

  const menu = await desk.titleBarMenu({x: 12.4, y: 44.6});
  assert.deepEqual(menu, {ok: true});
  assert.deepEqual(
    chamadas.find(([comando]) => comando === 'casca_barra_menu')?.[1],
    {x: 12.4, y: 44.6},
  );

  // A confirmação assíncrona do Rust chegou com o modo da plataforma.
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(desk.titleBarMode, 'system');
  assert.ok(chamadas.some(([comando]) => comando === 'casca_barra_modo'));
});

test('shim: titleBarMenu ignora chamada reentrante enquanto o popup ainda está em voo', async () => {
  const chamadas = [];
  /** @type {(valor: {ok: boolean}) => void} */
  let liberarPrimeiro = () => {};
  let vez = 0;
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (comando, args) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_barra_modo') return 'overlay';
      if (comando === 'casca_barra_menu') {
        vez += 1;
        if (vez === 1) {
          return new Promise((resolve) => { liberarPrimeiro = resolve; });
        }
        return {ok: true};
      }
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?b11fatia4-reentrada');
  const desk = globalThis.window.desk;

  const primeiro = desk.titleBarMenu({x: 12, y: 36});
  const segundo = await desk.titleBarMenu({x: 12, y: 36});
  assert.deepEqual(segundo, {ok: false});
  assert.equal(chamadas.filter(([c]) => c === 'casca_barra_menu').length, 1);

  liberarPrimeiro({ok: true});
  assert.deepEqual(await primeiro, {ok: true});

  const terceiro = await desk.titleBarMenu({x: 14, y: 38});
  assert.deepEqual(terceiro, {ok: true});
  assert.equal(chamadas.filter(([c]) => c === 'casca_barra_menu').length, 2);
});

test('shim: overlay inválido propaga a recusa do Rust sem pintar', async () => {
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (comando) => {
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_barra_overlay') {
        throw new Error('Barra de título: cor inválida (recebido "red"; esperado #rrggbb)');
      }
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?b11fatia4-invalido');
  const desk = globalThis.window.desk;
  await assert.rejects(
    desk.titleBarOverlay({color: 'red', symbolColor: '#000000', height: 43}),
    /cor inválida/,
  );
});

test('B9#3: boot sem matérias entrega uma sessão Livre que permite abrir PDF sem trocar de aba', async () => {
  const chamadas = [];
  const origem = '/sintetico/origem.pdf';
  const importado = '/sintetico/livre/origem.pdf';
  const pdf = Buffer.from('%PDF-1.4\n% prova sintética');
  let estadoJson = null;
  let estadoDoBackup = null;
  const bandejas = new Map();
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (comando, args) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_config') return {dir: '/sintetico', virgem: !estadoJson, estadoJson};
      if (comando === 'casca_gravar_estado') {
        if (Buffer.byteLength(args.estadoJson) > 1_000_000) throw new Error('estado excede 1 MB');
        estadoJson = args.estadoJson;
      }
      if (comando === 'casca_tray_gravar') {
        const bandeja = {attachments: args.images, pdfs: args.pdfs, notebooks: args.notebooks, items: []};
        bandejas.set(args.sessao, bandeja);
        return bandeja;
      }
      if (comando === 'casca_pending_ler') return bandejas.get(args.sessao);
      if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/backup'};
      if (comando === 'casca_copia_guardar_destino') return args.alvo;
      if (comando === 'casca_copia_preparar') return {planId: args.planId, materials: []};
      if (comando === 'casca_copia_confirmar_restauracao') return true;
      if (comando === 'casca_copia_aplicar') {
        estadoJson = estadoDoBackup;
        return {applied: true};
      }
      if (comando === 'casca_config_ler') return {existe: false, config: null, vault_existe: false};
      if (comando === 'casca_escolher') return {caminho: origem};
      if (comando === 'ler_pdf' && args.caminho === origem) return pdf.toString('base64');
      if (comando === 'casca_free_material_gravar') return {path: importado, bytes: pdf.length};
      if (comando === 'casca_stat_simples') return args.caminho === importado ? {tamanho: pdf.length, mtimeMs: 0, ehArquivo: true} : null;
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?b9primeiraLivre');
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  assert.equal(inicial.needsSetup, true);
  assert.equal(inicial.course, 'Livre');
  assert.equal(inicial.courseId, 'mesa-free');
  assert.match(inicial.session, /^free-session:/);
  assert.equal(inicial.state.courseId, inicial.courseId);
  assert.equal(inicial.pending, undefined);
  const anexos = [{path: '/sintetico/anexo.pdf', name: 'anexo.pdf', pages: 1}];
  const bandeja = await desk.traySave({pdfs: anexos});
  const aberto = await desk.freeOpenPdf();
  assert.ok(chamadas.some(([comando, args]) => comando === 'casca_escolher' && args.tipo === 'pdf'));
  assert.equal(aberto.session, inicial.session);
  assert.equal(aberto.workspace.materials[0].path, importado);
  assert.equal(aberto.state.pdfs[0].path, importado);
  assert.deepEqual(aberto.pending, bandeja);
  assert.deepEqual(aberto.pending.pdfs, anexos);
  assert.equal(JSON.parse(estadoJson).free.sessions[inicial.workspace.sessionId].pdfs[0].path, importado);

  const draft = 'Novo rascunho ainda não enviado';
  await desk.save({draft, pdfs: [{...aberto.state.pdfs[0], page: 4, scrollY: 320}]});
  await import('../casca-real/shim-boot.mjs?b9reabrirLivre');
  const reaberto = await globalThis.window.desk.init();
  assert.equal(reaberto.session, inicial.session);
  assert.equal(reaberto.state.draft, draft);
  assert.equal(reaberto.state.pdfs[0].path, importado);
  assert.equal(reaberto.state.pdfs[0].page, 4);
  assert.equal(reaberto.state.pdfs[0].scrollY, 320);

  const ativo = inicial.workspace.sessionId;
  const construcaoAtiva = 'AAAA'.repeat(90_000);
  const construcaoAnterior = 'BBBB'.repeat(90_000);
  const salvo = JSON.parse(estadoJson);
  salvo.free.sessions[ativo].ggbBase64 = construcaoAtiva;
  salvo.free.sessions.anterior = {ggbBase64: construcaoAnterior};
  estadoJson = JSON.stringify(salvo);
  await import('../casca-real/shim-boot.mjs?b9reabrirComConstrucoes');
  const deskComConstrucoes = globalThis.window.desk;
  assert.equal((await deskComConstrucoes.init()).state.ggbBase64, construcaoAtiva);
  const draftAtualizado = 'Rascunho com as duas construções guardadas';
  await deskComConstrucoes.save({draft: draftAtualizado});
  const persistido = JSON.parse(estadoJson);
  assert.equal(persistido.draft, draftAtualizado);
  assert.equal(persistido.ggbBase64, undefined);
  assert.equal(persistido.free.sessions[ativo].ggbBase64, construcaoAtiva);
  assert.equal(persistido.free.sessions.anterior.ggbBase64, construcaoAnterior);

  const construcaoRestaurada = 'CCCC'.repeat(90_000);
  persistido.free.sessions[ativo].ggbBase64 = construcaoRestaurada;
  estadoDoBackup = JSON.stringify(persistido);
  const previa = await deskComConstrucoes.backupRestorePreview('snap-sintetico');
  const restaurado = await deskComConstrucoes.backupRestoreApply(previa.planId);
  assert.equal(restaurado.data.state.ggbBase64, construcaoRestaurada);
  await deskComConstrucoes.save({draft: 'Salvo depois de restaurar'});
  assert.equal(JSON.parse(estadoJson).free.sessions[ativo].ggbBase64, construcaoRestaurada);
});
