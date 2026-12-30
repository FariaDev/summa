// @ts-check
/* Corpo rolável do painel de Backup — respiro da barra thin (micro-fatia
   Lote 1 / item 2, achado de `investiga-titlebar-e-backup`): em
   `backup-previa`, `.mesa-bkp-body` (`padding:16px 20px; overflow:auto`)
   transborda +20px (482 > 462). Sob `:where(*){scrollbar-width:thin}`, a
   barra vertical clássica ocupa 11px no Chromium (fiel → 503px) × 13px
   na WKWebView (porte → 501px), propagando −2px em 31 CAIXA.
   Mesmo padrão de `ajustarLarguraCorpoConfig` e `ajustarLarguraListaPaleta`,
   com gate `plataformaUsaCorrecoesWebKit`:
   - `win32` (WebView2/Chromium): não mexe no `paddingRight` nem liga observadores;
   - `darwin`/`linux` com `scrollHeight > clientHeight` e `respiro > 11`:
     ajusta `paddingRight` para `20 - (respiro - 11)` px (calha 13px → 18px);
   - sem overflow (`scrollHeight <= clientHeight`) ou `respiro <= 11`:
     remove o inline `paddingRight` (mantém os 20px do CSS). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {plataformaUsaCorrecoesWebKit} from '../casca-real/pre-mono-shim.mjs';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
const backupCss = readFileSync(new URL('../casca-real/src/backup-panel-style.mjs', import.meta.url), 'utf8');

function extrairAjustar() {
  const casamento = shim.match(/function ajustarLarguraCorpoBackup\(corpo, plataforma\) \{[\s\S]*?\n\}/);
  assert.ok(casamento, 'fonte de ajustarLarguraCorpoBackup localizada no shim');
  return new Function('plataformaUsaCorrecoesWebKit', `${casamento[0]}; return ajustarLarguraCorpoBackup;`)(
    plataformaUsaCorrecoesWebKit,
  );
}

function extrairAplicar() {
  const fnAjustar = shim.match(/function ajustarLarguraCorpoBackup\(corpo, plataforma\) \{[\s\S]*?\n\}/);
  const fnAplicar = shim.match(/function aplicarAjusteLarguraCorpoBackup\(plataforma\) \{[\s\S]*?\n\}/);
  assert.ok(fnAjustar, 'fonte de ajustarLarguraCorpoBackup localizada no shim');
  assert.ok(fnAplicar, 'fonte de aplicarAjusteLarguraCorpoBackup localizada no shim');
  return new Function(
    'document', 'window', 'MutationObserver', 'ResizeObserver', 'plataformaUsaCorrecoesWebKit', 'registrarReal',
    `${fnAjustar[0]}\n${fnAplicar[0]}\nreturn aplicarAjusteLarguraCorpoBackup;`,
  );
}

test('ajuste de largura do corpo do Backup existe no shim com gate de plataforma e é chamado no boot', () => {
  assert.ok(shim.includes('function ajustarLarguraCorpoBackup(corpo, plataforma)'), 'ajuste definido');
  assert.ok(shim.includes('plataformaUsaCorrecoesWebKit(plataforma)'), 'gate de plataforma presente');
  assert.ok(shim.includes('corpo.scrollHeight > corpo.clientHeight'), 'compensação só enquanto o corpo transborda');
  assert.ok(shim.includes('corpo.offsetWidth - corpo.clientWidth'), 'respiro medido no elemento (clássico × overlay)');
  assert.ok(shim.includes('function aplicarAjusteLarguraCorpoBackup(plataforma)'), 'ligação dos observadores definida');
  assert.ok(shim.includes('aplicarAjusteLarguraCorpoBackup(plataformaAtual());'), 'ajuste chamado no boot com plataformaAtual()');
});

test('win32 e calha <= 11px não mexem no paddingRight; darwin/linux compensam respiro > 11px; sem overflow limpa inline', () => {
  const ajustar = extrairAjustar();

  // win32 (WebView2/Chromium): nunca toca no paddingRight mesmo com overflow e respiro 13.
  let escritasWin = 0;
  const estiloWin = {};
  Object.defineProperty(estiloWin, 'paddingRight', {
    get() { return '28px'; },
    set() { escritasWin++; },
  });
  ajustar({scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 501, style: estiloWin}, 'win32');
  assert.equal(escritasWin, 0, 'win32: não escreve paddingRight');

  const corpoWinVazio = {scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 501, style: {paddingRight: ''}};
  ajustar(corpoWinVazio, 'win32');
  assert.equal(corpoWinVazio.style.paddingRight, '', 'win32: mantém paddingRight intacto');

  // darwin com calha clássica 13px e transbordo +20px (482 > 462): 20 - (13 - 11) = 18px.
  const corpoDarwin13 = {scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 501, style: {paddingRight: ''}};
  ajustar(corpoDarwin13, 'darwin');
  assert.equal(corpoDarwin13.style.paddingRight, '26px', 'darwin respiro 13px: paddingRight 28px→26px');

  // linux (WebKitGTK) segue o mesmo gate WebKit.
  const corpoLinux13 = {scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 501, style: {paddingRight: ''}};
  ajustar(corpoLinux13, 'linux');
  assert.equal(corpoLinux13.style.paddingRight, '26px', 'linux respiro 13px: paddingRight 28px→26px');

  // darwin com respiro 12px: compensa só 1px (20 - 1 = 19px).
  const corpoDarwin12 = {scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 502, style: {paddingRight: ''}};
  ajustar(corpoDarwin12, 'darwin');
  assert.equal(corpoDarwin12.style.paddingRight, '27px', 'darwin respiro 12px: compensa 1px');

  // darwin com respiro <= 11px (igual ao Chromium ou overlay 0): não aplica compensação.
  let escritas11 = 0;
  const estilo11 = {};
  Object.defineProperty(estilo11, 'paddingRight', {
    get() { return ''; },
    set() { escritas11++; },
  });
  ajustar({scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 503, style: estilo11}, 'darwin');
  assert.equal(escritas11, 0, 'darwin respiro 11px: não escreve inline paddingRight (mantém 20px do CSS)');

  const corpoOverlay = {scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 514, style: {paddingRight: '26px'}};
  ajustar(corpoOverlay, 'darwin');
  assert.equal(corpoOverlay.style.paddingRight, '', 'darwin overlay (respiro 0): limpa inline paddingRight');

  // Sem overflow (scrollHeight <= clientHeight): restaura/remove inline paddingRight.
  const corpoSemOverflow = {scrollHeight: 462, clientHeight: 462, offsetWidth: 514, clientWidth: 501, style: {paddingRight: '26px'}};
  ajustar(corpoSemOverflow, 'darwin');
  assert.equal(corpoSemOverflow.style.paddingRight, '', 'sem overflow: remove inline paddingRight (restaura 20px do CSS)');

  // Idempotência: valor já aplicado não é reescrito (evita laço com observadores).
  let escritasIgual = 0;
  const estiloIgual = {};
  Object.defineProperty(estiloIgual, 'paddingRight', {
    get() { return '26px'; },
    set() { escritasIgual++; },
  });
  ajustar({scrollHeight: 482, clientHeight: 462, offsetWidth: 514, clientWidth: 501, style: estiloIgual}, 'darwin');
  assert.equal(escritasIgual, 0, 'valor já aplicado não é reescrito');

  assert.doesNotThrow(() => ajustar(null, 'darwin'), 'sem corpo na página: retorno silencioso');
});

test('observadores reagem a abertura do painel, mutação do corpo e resize sem observar style nem ligar no win32', () => {
  /** @type {Array<{alvo: any, opcoes: any, cb: () => void}>} */
  const mutacoes = [];
  /** @type {Array<{alvo: any, cb: () => void}>} */
  const resizes = [];
  /** @type {Array<() => void>} */
  const ouvintesResize = [];
  /** @type {string[]} */
  const eventos = [];

  class MutationObserverFalso {
    constructor(cb) { this.cb = cb; }
    observe(alvo, opcoes) { mutacoes.push({alvo, opcoes, cb: this.cb}); }
  }
  class ResizeObserverFalso {
    constructor(cb) { this.cb = cb; }
    observe(alvo) { resizes.push({alvo, cb: this.cb}); }
  }

  const painel = {dataset: {}};
  const corpo = {
    dataset: {},
    scrollHeight: 462,
    clientHeight: 462,
    offsetWidth: 514,
    clientWidth: 501,
    style: {paddingRight: ''},
    closest(sel) { return sel === '#mesa-backup-panel' ? painel : null; },
  };
  let presente = false;
  const body = {dataset: {}};
  const doc = {
    body,
    querySelector(sel) {
      return presente && sel === '#mesa-backup-panel .mesa-bkp-body' ? corpo : null;
    },
  };
  const win = {
    addEventListener(tipo, fn) {
      if (tipo === 'resize') ouvintesResize.push(fn);
    },
  };

  // win32 não liga nenhum observador nem ouvinte.
  const aplicarWin = extrairAplicar()(doc, win, MutationObserverFalso, ResizeObserverFalso, plataformaUsaCorrecoesWebKit, (m) => eventos.push(m));
  assert.equal(aplicarWin('win32'), false, 'win32 retorna false');
  assert.equal(mutacoes.length, 0, 'win32 não cria MutationObserver');
  assert.equal(resizes.length, 0, 'win32 não cria ResizeObserver');
  assert.equal(ouvintesResize.length, 0, 'win32 não registra listener de resize');
  assert.deepEqual(eventos, [], 'win32 não registra backupLargura');

  // darwin liga observador no document.body e resize; idempotente.
  const aplicarMac = extrairAplicar()(doc, win, MutationObserverFalso, ResizeObserverFalso, plataformaUsaCorrecoesWebKit, (m) => eventos.push(m));
  assert.equal(aplicarMac('darwin'), true, 'darwin retorna true');
  assert.equal(aplicarMac('darwin'), true, 'segunda chamada é idempotente');
  assert.equal(mutacoes.length, 1, 'um MutationObserver em document.body');
  assert.equal(ouvintesResize.length, 1, 'um listener de resize em window');
  assert.deepEqual(eventos, ['backupLargura'], 'registra backupLargura uma vez');

  // Painel inserido no DOM: observer de document.body descobre e liga corpo + painel + ResizeObserver.
  presente = true;
  mutacoes[0].cb();
  const obsCorpo = mutacoes.find((m) => m.alvo === corpo);
  const obsPainel = mutacoes.find((m) => m.alvo === painel);
  assert.ok(obsCorpo, 'MutationObserver ligado em .mesa-bkp-body');
  assert.ok(!obsCorpo.opcoes.attributeFilter.includes('style'), 'observer do corpo não observa style (sem laço)');
  assert.ok(obsPainel, 'MutationObserver ligado em #mesa-backup-panel');
  assert.deepEqual(obsPainel.opcoes.attributeFilter, ['open'], 'observer do painel observa abertura/fechamento');
  assert.equal(resizes.length, 1, 'ResizeObserver ligado em .mesa-bkp-body');

  // Abertura do painel com overflow → 18px.
  corpo.scrollHeight = 482;
  obsPainel.cb();
  assert.equal(corpo.style.paddingRight, '26px', 'abertura com overflow aplica 18px');

  // Mutação de conteúdo reduzindo altura (sem overflow) → limpa inline.
  corpo.scrollHeight = 440;
  obsCorpo.cb();
  assert.equal(corpo.style.paddingRight, '', 'mutação sem overflow limpa inline');

  // Resize trazendo overflow de volta → 18px.
  corpo.scrollHeight = 482;
  resizes[0].cb();
  assert.equal(corpo.style.paddingRight, '26px', 'ResizeObserver com overflow aplica 18px');

  // window resize sem overflow → limpa inline.
  corpo.scrollHeight = 462;
  ouvintesResize[0]();
  assert.equal(corpo.style.paddingRight, '', 'window resize sem overflow limpa inline');
});

test('casca.html regenerado carrega o ajuste do corpo do Backup', () => {
  assert.ok(casca.includes('ajustarLarguraCorpoBackup'), 'o ajuste do corpo do Backup está no bloco gerado');
  assert.ok(casca.includes('aplicarAjusteLarguraCorpoBackup'), 'a ligação dos observadores do Backup está no bloco gerado');
});

test('CSS do painel de Backup não leva o respiro da barra do porte', () => {
  assert.ok(!backupCss.includes('scrollbar-gutter'), 'backup-panel-style.mjs sem scrollbar-gutter');
  assert.ok(!backupCss.includes('::-webkit-scrollbar'), 'backup-panel-style.mjs sem ::-webkit-scrollbar');
  assert.ok(backupCss.includes('.mesa-bkp .mesa-bkp-body{display:flex;gap:var(--space-6,16px);min-height:0;padding:20px 28px 24px;overflow:auto}'), 'regra do corpo localizada');
});
