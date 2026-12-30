// @ts-check
/* Setup offline do GeoGebra como a 1.5.3: a dica da janela offline do HTML
   servido pelo host é a mesma frase de desk/ggb.html:41 (sem comando
   inventado do porte); o aviso online segue o da fiel. O modo é decidido no
   Rust, então este teste aplica a mesma substituição do marcador antes da VM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const HTML = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ggb.html'), 'utf8');

/**
 * Executa o script principal do ggb.html servido pelo host numa VM mínima e
 * devolve o callback do aviso de 20 s (o `setTimeout` que mostra `#ggb-error`).
 * @param {boolean} offline
 */
function montarPagina(offline) {
  const marcador = 'const OFFLINE=false;';
  assert.ok(HTML.includes(marcador), 'o marcador host-authoritative existe no fonte');
  const htmlServido = offline ? HTML.replace(marcador, 'const OFFLINE=true;') : HTML;
  const inicio = htmlServido.indexOf('<script>');
  const fim = htmlServido.indexOf('</script>', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'o script principal do ggb.html existe');
  const bloco = htmlServido.slice(inicio + '<script>'.length, fim);
  /** @type {Record<string, {textContent: string, style: Record<string, string>}>} */
  const elementos = {};
  /** @param {string} id */
  const elemento = (id) => {
    elementos[id] ||= {textContent: '', style: {}};
    return elementos[id];
  };
  /** @type {Array<{ms: number, fn: () => void}>} */
  const timers = [];
  const janelaFalsa = {addEventListener: () => {}, innerWidth: 800, innerHeight: 600};
  const documentoFalso = {
    getElementById: elemento,
    createElement: () => ({}),
    head: {append: () => {}},
    addEventListener: () => {},
  };
  const contexto = vm.createContext({
    window: janelaFalsa,
    document: documentoFalso,
    location: {protocol: 'mesa-ggb:', href: 'mesa-ggb://app/ggb.html'},
    URL,
    setTimeout: (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
      timers.push({ms, fn});
      return timers.length;
    },
    clearTimeout: () => {},
    console,
  });
  vm.runInContext(bloco, contexto);
  return {elementos, timers};
}

test('janela offline do porte mostra a mesma dica da 1.5.3, sem comando inventado', () => {
  const {elementos, timers} = montarPagina(true);
  const prazo = timers.find((t) => t.ms === 20000);
  assert.ok(prazo, 'a página agenda o aviso de 20 s');
  prazo.fn();
  assert.equal(
    elementos['ggb-error'].textContent,
    'Não foi possível carregar o GeoGebra. Recarregue a aba. Se continuar assim, rode npm run geogebra:offline para baixar o pacote de novo.',
  );
  assert.equal(elementos['ggb-error'].style.display, 'flex');
  assert.ok(!HTML.includes('summa-nativo-tauri --geogebra-offline'), 'não inventa comando do porte');
});

test('janela online mantém o aviso de conexão da 1.5.3', () => {
  const {elementos, timers} = montarPagina(false);
  const prazo = timers.find((t) => t.ms === 20000);
  assert.ok(prazo, 'a página agenda o aviso de 20 s');
  prazo.fn();
  assert.equal(
    elementos['ggb-error'].textContent,
    'Não foi possível carregar o GeoGebra. Verifique a conexão com a internet e recarregue a aba.',
  );
});
