// @ts-check
/* Conferir discreto: preenchido só enquanto a captura não volta, e o ícone na
   cor da matéria a 3:1 sobre a caixa de mensagem. Roda o `chat-conferir.mjs`
   inteiro, com a captura de mentira. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {luminance, subjectTones} from '../casca-real/src/subject.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(`../casca-real/${rel}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

function montar(/** @type {() => Promise<any>} */ captura, {rodada = false} = {}) {
  const botao = {ocupado: 'false', setAttribute(/** @type {string} */ nome, /** @type {string} */ valor) { if (nome === 'aria-busy') botao.ocupado = valor; }};
  const nada = () => {};
  /** @type {Record<string, any>} */
  const deps = {
    $: (/** @type {string} */ s) => (s === '#check' ? botao : null), S: {appConfig: {desk: {}}, captureOk: true, busy: false},
    window: {desk: {captureReady: captura}, dispatchEvent: nada}, CustomEvent: class {}, toast: nada, uiMessage: String, uiText: String,
    conferirAppName: () => 'Xournal++', conferirCore: {buttonLabel: String, defaultApp: () => 'Xournal++', attachedText: String},
    beginCaptureLock: () => ({}), endCaptureLock: nada, captureLockValid: () => true, layoutSnapshot: () => ({}),
    roundLocked: () => rodada, roundAction: captura, addAttachments: async () => 1, playShutter: nada, composerField: () => null,
  };
  const fonte = ler('src/chat/chat-conferir.mjs').replace(/^import [\s\S]*?;\n/gm, '').replaceAll(/^export /gm, '');
  return {botao, conferir: new Function(...Object.keys(deps), `${fonte}\nreturn conferir;`)(...Object.values(deps))};
}

for (const [nome, fim, rodada] of /** @type {[string, (r: any) => void, boolean][]} */ ([
  ['quando a captura volta', (r) => r.volta({absent: true}), false],
  ['quando a captura falha', (r) => r.falha(new Error('sem janela')), false],
  ['no simulado', (r) => r.volta(), true],
])) test(`o Conferir fica preenchido durante a captura e volta ao neutro ${nome}`, async () => {
  const r = /** @type {any} */ ({});
  const {botao, conferir} = montar(() => new Promise((volta, falha) => Object.assign(r, {volta, falha})), {rodada});
  assert.equal(botao.ocupado, 'false');
  const pedido = conferir();
  await Promise.resolve();
  assert.equal(botao.ocupado, 'true');
  fim(r);
  await pedido;
  assert.equal(botao.ocupado, 'false');
});

test('o Conferir do chat lateral não acende o da conversa principal', async () => {
  const r = /** @type {any} */ ({});
  const {botao, conferir} = montar(() => new Promise((volta) => { r.volta = volta; }));
  const pedido = conferir({attach: async () => 1, shutter: null, focus() {}});
  assert.equal(botao.ocupado, 'false');
  r.volta({absent: true});
  await pedido;
});

test('o ícone na cor da matéria passa de 3:1 sobre a caixa, no claro e no escuro', () => {
  const style = ler('style.css');
  const tons = (/** @type {string} */ nome) => new RegExp(`--${nome}:light-dark\\((#\\w{6}),(#\\w{6})\\)`).exec(style)?.slice(1) ?? [];
  const parte = Number(/--check-icon:light-dark\(color-mix\(in oklab,var\(--subject\) (\d+)%,black\),var\(--subject\)\)/.exec(ler('src/tutor/tutor.css'))?.[1]) / 100;
  /* Misturar com preto em oklab multiplica a luminância pelo cubo da parte. */
  const [caixaClara, caixaEscura] = tons('raised').map(luminance);
  const proprias = ['#ffff00', '#000000', '#ffffff', '#0f7b55'].map((cor) => { const t = subjectTones(cor); return [t?.light ?? '', t?.dark ?? '']; });
  for (const [claro, escuro] of [...['calc', 'fis', 'alg', 'comp', 'geo', 'est', 'qui'].map((id) => tons(`sub-${id}`)), ...proprias]) {
    assert.ok((caixaClara + 0.05) / (luminance(claro) * parte ** 3 + 0.05) >= 3, `claro ${claro}`);
    assert.ok((luminance(escuro) + 0.05) / (caixaEscura + 0.05) >= 3, `escuro ${escuro}`);
  }
});

test('o botão de parar mostra só o desenho; o nome fica no rótulo de acessibilidade', () => {
  const raiz = new URL('../casca-real/', import.meta.url);
  const main = readFileSync(new URL('src/main.mjs', raiz), 'utf8');
  assert.match(main, /labelBtn\(\$\('#stop'\),'square'\);\$\('#stop'\)\?\.setAttribute\('aria-label',t\('composer\.stop'\)\)/, 'texto num botão redondo de 36 px sai cortado');
});
