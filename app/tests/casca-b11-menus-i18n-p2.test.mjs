// @ts-check
/* B.11 menus/i18n P2 (P2-3/P2-5/P2-9 na parte JS): o `setKeymap` do shim
   ganha os tetos do preload fiel (lança e não instala nada acima de 40),
   a intenção de zoom de janela vira função pura testável e o shim-boot a
   aplica só quando o renderer não consumiu a tecla (sem painel de PDF);
   o redirect do `main.js` passa a montar o `?lang=` do idioma resolvido.
   Os lados Rust (ordem do Editar, tecla multibyte, teto ordenado, idioma
   resolvido, diálogo e flush no sair) têm prova nomeada no `cargo test`. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {criarMetodosAtalhos, intencaoZoomJanela} from '../casca-real/atalhos-shim.mjs';

const raizTauri = join(dirname(fileURLToPath(import.meta.url)), '..');
const lerTauri = (relativo) => readFileSync(join(raizTauri, relativo), 'utf8');

const descritor = (id) => ({
  id,
  current: {key: 'k', code: 'KeyK', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false},
  defaults: [{key: 'k', code: 'KeyK', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false}],
});

test('P2-3 intencaoZoomJanela espelha o zoomIntent fiel estendido ao reset', () => {
  assert.equal(intencaoZoomJanela({key: '=', metaKey: true}), 'aumentar');
  assert.equal(intencaoZoomJanela({key: '+', ctrlKey: true}), 'aumentar');
  assert.equal(intencaoZoomJanela({key: '-', metaKey: true}), 'diminuir');
  assert.equal(intencaoZoomJanela({key: '0', metaKey: true}), 'resetar');
  assert.equal(intencaoZoomJanela({key: '=', metaKey: true, altKey: true}), null);
  assert.equal(intencaoZoomJanela({key: '=', metaKey: false, ctrlKey: false}), null);
  assert.equal(intencaoZoomJanela({key: 'a', metaKey: true}), null);
  assert.equal(intencaoZoomJanela(null), null);
});

test('P2-9 setKeymap lanca acima do teto e nao instala nada', async () => {
  const metodos = criarMetodosAtalhos({registrarReal() {}, registrarChamada() {}});
  await metodos.setKeymap({menu: {stop: 'F9'}, keys: [descritor('acao-um')]});
  const antes = metodos.__atalhosParaTeste();
  assert.deepEqual(antes.menu, {stop: 'F9'});

  const menu41 = Object.fromEntries(Array.from({length: 41}, (_, n) => [`x${n}`, 'F1']));
  await assert.rejects(
    () => metodos.setKeymap({menu: menu41, keys: []}),
    /excede o limite de 40 entradas/,
  );
  const keys41 = Array.from({length: 41}, (_, n) => descritor(`acao-${n}`));
  await assert.rejects(
    () => metodos.setKeymap({menu: {}, keys: keys41}),
    /excede o limite de 40 entradas/,
  );
  await assert.rejects(
    () => metodos.setKeymap({menu: {stop: 'CmdOrCtrl+' + 'x'.repeat(40)}, keys: []}),
    /excede o limite de 40 caracteres/,
  );
  assert.deepEqual(metodos.__atalhosParaTeste(), antes, 'nada mudou depois dos recusados');

  /* Id fora do mapa do menu não dispara o teto de accelerator (a fiel o
     salta antes do corte) — e o limite exato de 40 instala. */
  await metodos.setKeymap({menu: {desconhecido: 'CmdOrCtrl+' + 'x'.repeat(40)}, keys: []});
  const menu40 = Object.fromEntries(Array.from({length: 40}, (_, n) => [`x${n}`, 'F1']));
  await metodos.setKeymap({menu: menu40, keys: []});
  assert.equal(Object.keys(metodos.__atalhosParaTeste().menu).length, 40);
});

test('P2-9 textos do teto vem do idioma corrente injetado', async () => {
  const metodos = criarMetodosAtalhos({
    registrarReal() {},
    registrarChamada() {},
    textoErroMapa: () => 'The keymap exceeds the 40-entry limit.',
  });
  const menu41 = Object.fromEntries(Array.from({length: 41}, (_, n) => [`x${n}`, 'F1']));
  await assert.rejects(() => metodos.setKeymap({menu: menu41, keys: []}), /40-entry limit/);
});

test('P2-5 redirect do main.js usa o idioma resolvido do host', () => {
  const main = lerTauri('src/main.js');
  assert.match(main, /config\.idiomaResolvido/, 'o redirect lê idiomaResolvido');
  assert.match(main, /idiomaRedirect/, 'o ?lang= nasce do resolvido também no virgem');
});

test('P2-13/P2-14/P2-10 fiação Rust presente nas fontes', () => {
  const janela = lerTauri('src-tauri/src/janela.rs');
  assert.match(janela, /OkCancelCustom\(texto_cancelar, confirmar\.clone\(\)\)/, 'ordem [cancelar, confirmar]');
  assert.match(janela, /rotulo_do_resultado_confirmacao\(/, 'resultado pelo rótulo, não pela posição');
  assert.doesNotMatch(janela, /blocking_show_with_result\(/, 'sem o remap OkCancelCustom do plugin');
  assert.match(janela, /dialogo_confirmar_nativo\(/, 'provedor rfd direto nos 3 SO');
  assert.doesNotMatch(janela, /\.title\("Chat lateral"\)/, 'sem título PT fixo na lateral');
  assert.match(janela, /url_da_lateral\(/, 'lateral abre com ?lang=');
  const lib = lerTauri('src-tauri/src/lib.rs');
  assert.match(lib, /ExitRequested/, 'saída pelo menu interceptada (flush do P2-10)');
  assert.match(lib, /saida_precisa_de_flush/, 'a decisão do flush é nomeada e testada no cargo');
});

test('P2-3 shim-boot aplica o zoom só sem dono e com o documento presente', async () => {
  const ouvintes = [];
  globalThis.window = globalThis;
  globalThis.location = {search: '?lang=pt-BR', href: 'tauri://localhost/casca.html?lang=pt-BR'};
  Object.defineProperty(globalThis, 'navigator', {
    value: {language: 'pt-BR', userAgent: 'node', platform: 'MacIntel'},
    configurable: true,
  });
  globalThis.addEventListener = (tipo, fn, opcoes) => { ouvintes.push({tipo, fn, opcoes}); };
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (comando) => {
      if (comando === 'config_inicial') return {cascaReal: true, dir: '/tmp/casca', idiomaSalvo: null, idiomaResolvido: 'pt-BR'};
      if (comando === 'casca_config_ler') return {ok: true, config: {}};
      if (comando === 'casca_menu_atualizar') return 6;
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs');
  const deTeclaBolha = ouvintes.filter((o) => o.tipo === 'keydown' && o.opcoes !== true);
  assert.ok(deTeclaBolha.length >= 1, 'o shim-boot registrou o ouvinte de zoom (bolha)');

  const estilo = {};
  globalThis.document = {documentElement: {style: estilo}};
  const disparar = (evento) => {
    for (const ouvinte of deTeclaBolha) {
      try { ouvinte.fn(evento); } catch { /* outros ouvintes do boot não são o zoom */ }
    }
  };
  const aguardarTicks = () => new Promise((resolve) => setTimeout(resolve, 15));

  disparar({key: '=', metaKey: true, altKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }});
  await aguardarTicks();
  assert.equal(estilo.zoom, '1.2', 'Mod+= sem dono zoa a janela em um passo');

  disparar({key: '=', metaKey: true, altKey: false, defaultPrevented: true, preventDefault() { this.defaultPrevented = true; }});
  await aguardarTicks();
  assert.equal(estilo.zoom, '1.2', 'com o renderer consumindo (painel), o zoom da janela não mexe');

  disparar({key: '0', metaKey: true, altKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }});
  await aguardarTicks();
  assert.equal(estilo.zoom, '1', 'Mod+0 reseta o fator');
});
