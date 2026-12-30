// @ts-check
/* B.11 fatia 14: o produtor do atalho ⌘⇧G / item de menu Conferir
   GeoGebra e a captura offline do ggbShot. O bloco da ponte é o do
   public/ggb.html de verdade (vm, como em casca-ggb.test.mjs): a
   'captura' escolhe o maior canvas e devolve null quando ele lança.
   O elo menu→evento→shim e a sonda de prova são contratos de fonte
   (o gesto real se prova no WKWebView pelos scripts da fatia). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ler = (/** @type {string} */ relativo) => readFileSync(path.join(RAIZ, relativo), 'utf8');

/** Extrai o bloco da ponte B.4 do ggb.html real. */
function blocoDaPonte() {
  const html = ler('public/ggb.html');
  const inicio = html.indexOf('/* Ponte B.4');
  const fim = html.indexOf('</script>', inicio);
  assert.ok(inicio > 0 && fim > inicio, 'o bloco da ponte existe no ggb.html');
  return html.slice(html.lastIndexOf('<script>', inicio) + '<script>'.length, fim);
}

/** Monta a janela fake com os canvases dados e roda o bloco da ponte. */
function montarPagina(/** @type {Array<{w: number, h: number, dataUrl?: string, lancar?: boolean}>} */ canvases) {
  /** @type {Array<(ev: any) => void>} */
  const ouvintes = [];
  /** @type {Array<any>} */
  const postadas = [];
  const raiz = {
    querySelectorAll: () => canvases.map((c) => ({
      getBoundingClientRect: () => ({width: c.w, height: c.h}),
      toDataURL: () => {
        if (c.lancar) throw new Error('canvas sujo (fake)');
        return c.dataUrl || null;
      },
    })),
  };
  const janelaFalsa = {
    __ggbReady: true,
    ggbApplet: {
      getAllObjectNames: () => '',
      getCommandString: () => '',
      getDefinitionString: () => '',
      getValueString: () => '',
    },
    addEventListener: (/** @type {string} */ _tipo, /** @type {(ev: any) => void} */ fn) => ouvintes.push(fn),
    parent: {postMessage: (/** @type {any} */ msg) => postadas.push(msg)},
  };
  const documentoFalso = {
    referrer: 'tauri://localhost/casca.html',
    getElementById: (/** @type {string} */ id) => id === 'ggb' ? raiz : null,
  };
  const contexto = vm.createContext({
    window: janelaFalsa,
    document: documentoFalso,
    URL,
    setInterval,
    clearInterval,
  });
  vm.runInContext(blocoDaPonte(), contexto);
  const pedirCaptura = () => {
    for (const ouvir of ouvintes) {
      ouvir({data: {origem: 'summa-ggb-pai', tipo: 'summa-ggb-pedido', id: 'pedido-1', comando: 'captura'}, origin: 'tauri://localhost', source: janelaFalsa.parent});
    }
    return postadas.find((m) => m.id === 'pedido-1');
  };
  return {pedirCaptura};
}

test('captura offline: o maior canvas vence e o dataUrl volta no formato do ggbShot', () => {
  const {pedirCaptura} = montarPagina([
    {w: 10, h: 10, dataUrl: 'data:image/png;base64,PEQUENO'},
    {w: 900, h: 600, dataUrl: 'data:image/png;base64,MAIOR'},
    {w: 300, h: 300, dataUrl: 'data:image/png;base64,MEDIO'},
  ]);
  const resposta = pedirCaptura();
  assert.equal(resposta?.ok, true);
  assert.equal(resposta?.resultado?.dataUrl, 'data:image/png;base64,MAIOR');
});

test('captura offline: canvas que lança no toDataURL e quadro sem canvas valem null (o pai trata como shotEmpty)', () => {
  const lancando = montarPagina([{w: 900, h: 600, lancar: true}]);
  assert.equal(lancando.pedirCaptura()?.resultado?.dataUrl, null);
  const vazio = montarPagina([]);
  assert.equal(vazio.pedirCaptura()?.resultado?.dataUrl, null);
});

test('produtor do gesto: item de menu, evento oficial e assinatura no shim apontam para o mesmo canal', () => {
  const menuRs = ler('src-tauri/src/menu.rs');
  assert.match(menuRs, /"menu:ggb-check"\s*=>\s*Some\("casca-menu-geogebra"\)/, 'id do item traduz para o evento oficial');
  assert.match(menuRs, /\("ggb-check", Some\("CmdOrCtrl\+Shift\+G"\)\)/, 'accelerator fiel ⌘⇧G');
  const libRs = ler('src-tauri/src/lib.rs');
  assert.match(libRs, /\.on_menu_event\(/, 'o app liga o clique do menu ao tratar_clique');
  assert.match(libRs, /tratar_clique/, 'o clique emite o evento para a janela principal');
  const shim = ler('casca-real/shim-boot.mjs');
  assert.match(shim, /\['casca-menu-geogebra', 'onMenuGeogebra'\]/, 'a mesa do shim traduz o evento para o canal do renderer');
  assert.match(shim, /escutarEventoTauri\(eventoTauri, \(\) => dispararOuvintes\(canalDesk, undefined\)\)/,
    'o shim assina cada evento da mesa e dispara o listener do renderer (o produtor que faltava provar)');
});

test('sonda de prova ggb: o Rust aceita o modo e o shim despacha com os marcos do gesto', () => {
  assert.ok(modoDeProvaAceito('ggb'), 'lado_prova_de aceita o modo ggb');
  const shim = ler('casca-real/shim-boot.mjs');
  assert.match(shim, /if \(modo === 'ggb'\)/, 'a sonda despacha o modo ggb');
  for (const marco of ['pronta-atalho', 'atalho-ok', 'pronta-menu', 'menu-ok']) {
    assert.ok(shim.includes(`sondaGgb14`), 'a sonda se registra como sondaGgb14');
    assert.ok(shim.includes(marco), `marco ${marco} presente`);
  }
});
