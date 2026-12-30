// @ts-check
/* Benchmark sintético (Node, sem GUI) para validar a materialização por
   proximidade (150% do viewport) em uma conversa longa (≥200 mensagens):
   - mede o tempo de `materializarMensagensProximas` por passo de rolagem;
   - verifica que apenas uma janela local fica materializada (o resto mantém
     `content-visibility:auto;contain-intrinsic-size:auto 160px`);
   - verifica ausência de pulo visível (toda bolha visível já entra na vista
     materializada com sua altura real, sem troca 160px→real dentro da tela).
   Uso: node scripts/medir-mensagens-rolagem-sintetico.mjs [qtdMensagens=240] */
import {performance} from 'node:perf_hooks';
import {
  ALTURA_RESERVA_MENSAGEM,
  CLASSE_MENSAGEM_MATERIALIZADA,
  FATOR_PROXIMIDADE_MENSAGENS,
  materializarMensagensProximas,
} from '../casca-real/mensagens-rolagem-shim.mjs';

const TOTAL_MENSAGENS = Math.max(200, Number.parseInt(process.argv[2] || '240', 10) || 240);
const LARGURA_VIEWPORT = 390;
const ALTURA_VIEWPORT = 731;
const PASSO_ROLAGEM = 200;

/** Alturas determinísticas imitando alternância usuário (curta) / tutor (longa). */
const mensagensEstado = Array.from({length: TOTAL_MENSAGENS}, (_, indice) => {
  const alturaReal = indice % 2 === 0
    ? 64 + ((indice * 17) % 48)
    : 180 + ((indice * 53) % 280);
  return {
    indice,
    alturaReal,
    alturaLembrada: /** @type {number|null} */ (null),
    topo: 0,
    classes: new Set(['message']),
  };
});

/** Recalcula o y de cada mensagem simulando `content-visibility:auto;contain-intrinsic-size:auto 160px`. */
function recalcularLayout(/** @type {number} */ scrollTop) {
  let y = 0;
  for (let i = 0; i < mensagensEstado.length; i++) {
    const m = mensagensEstado[i];
    const ehUltima = i === mensagensEstado.length - 1;
    const mat = m.classes.has(CLASSE_MENSAGEM_MATERIALIZADA) || ehUltima;
    if (mat) m.alturaLembrada = m.alturaReal;
    const altura = mat ? m.alturaReal : (m.alturaLembrada ?? ALTURA_RESERVA_MENSAGEM);
    m.topo = y - scrollTop;
    y += altura;
  }
  return y;
}

const nos = mensagensEstado.map((m) => ({
  classList: {
    contains: (/** @type {string} */ c) => m.classes.has(c),
    add: (/** @type {string} */ c) => { m.classes.add(c); },
    remove: (/** @type {string} */ c) => { m.classes.delete(c); },
  },
  getBoundingClientRect: () => {
    const ehUltima = m.indice === mensagensEstado.length - 1;
    const mat = m.classes.has(CLASSE_MENSAGEM_MATERIALIZADA) || ehUltima;
    const h = mat ? m.alturaReal : (m.alturaLembrada ?? ALTURA_RESERVA_MENSAGEM);
    return {left: 0, top: m.topo, width: LARGURA_VIEWPORT, height: h, right: LARGURA_VIEWPORT, bottom: m.topo + h};
  },
}));

const lista = {
  children: nos,
  get lastElementChild() { return nos[nos.length - 1] || null; },
  getBoundingClientRect: () => ({left: 0, top: 0, width: LARGURA_VIEWPORT, height: ALTURA_VIEWPORT, right: LARGURA_VIEWPORT, bottom: ALTURA_VIEWPORT}),
  querySelectorAll: (/** @type {string} */ sel) => (sel === ':scope > .message:not(:last-child)' ? nos.slice(0, -1) : []),
};

const doc = {
  documentElement: {clientWidth: LARGURA_VIEWPORT, clientHeight: ALTURA_VIEWPORT},
  defaultView: {innerWidth: LARGURA_VIEWPORT, innerHeight: ALTURA_VIEWPORT},
  querySelector: (/** @type {string} */ sel) => (sel === '#messages' ? lista : null),
};

const alturaTotalInicial = recalcularLayout(0);
materializarMensagensProximas(doc);

/** @type {number[]} */
const temposMs = [];
let maxMaterializadas = 0;
let somaMaterializadas = 0;
let pulosVisiveis = 0;
let passos = 0;

/** @param {number} scrollTop */
function avaliarPasso(scrollTop) {
  recalcularLayout(scrollTop);
  // Antes de atualizar a janela, verifica se alguma bolha já visível na tela
  // entraria sem estar materializada (altura 160px vs real).
  for (let i = 0; i < mensagensEstado.length - 1; i++) {
    const m = mensagensEstado[i];
    const hAntes = m.classes.has(CLASSE_MENSAGEM_MATERIALIZADA)
      ? m.alturaReal
      : (m.alturaLembrada ?? ALTURA_RESERVA_MENSAGEM);
    const visivel = m.topo < ALTURA_VIEWPORT && m.topo + hAntes > 0;
    if (visivel && !m.classes.has(CLASSE_MENSAGEM_MATERIALIZADA) && hAntes !== m.alturaReal) {
      pulosVisiveis += 1;
    }
  }
  const inicio = performance.now();
  materializarMensagensProximas(doc);
  temposMs.push(performance.now() - inicio);
  recalcularLayout(scrollTop);
  const qtdMat = mensagensEstado.slice(0, -1).filter((m) => m.classes.has(CLASSE_MENSAGEM_MATERIALIZADA)).length;
  maxMaterializadas = Math.max(maxMaterializadas, qtdMat);
  somaMaterializadas += qtdMat;
  passos += 1;
}

const maxScroll = Math.max(0, alturaTotalInicial - ALTURA_VIEWPORT);
for (let s = 0; s <= maxScroll; s += PASSO_ROLAGEM) avaliarPasso(s);
for (let s = maxScroll; s >= 0; s -= PASSO_ROLAGEM) avaliarPasso(s);

const ordenados = [...temposMs].sort((a, b) => a - b);
const somaMs = temposMs.reduce((a, b) => a + b, 0);
const p95Ms = ordenados[Math.min(ordenados.length - 1, Math.floor(ordenados.length * 0.95))];
const maxMs = ordenados[ordenados.length - 1];
const mediaMat = somaMaterializadas / passos;

const resumo = {
  totalMensagens: TOTAL_MENSAGENS,
  viewport: `${LARGURA_VIEWPORT}x${ALTURA_VIEWPORT}`,
  fatorProximidade: FATOR_PROXIMIDADE_MENSAGENS,
  passoRolagemPx: PASSO_ROLAGEM,
  passos,
  materializadasMedia: Number(mediaMat.toFixed(1)),
  materializadasMax: maxMaterializadas,
  autoPreservadasMin: TOTAL_MENSAGENS - 1 - maxMaterializadas,
  pulosVisiveis,
  tempoMedioMs: Number((somaMs / passos).toFixed(4)),
  tempoP95Ms: Number(p95Ms.toFixed(4)),
  tempoMaxMs: Number(maxMs.toFixed(4)),
};
console.log(JSON.stringify(resumo, null, 2));

if (pulosVisiveis > 0) {
  console.error(`FALHA: ${pulosVisiveis} pulo(s) visível(is) detectado(s).`);
  process.exit(1);
}
if (maxMaterializadas >= TOTAL_MENSAGENS - 1) {
  console.error(`FALHA: materializou todas as ${TOTAL_MENSAGENS - 1} mensagens (virtualização perdida).`);
  process.exit(1);
}
