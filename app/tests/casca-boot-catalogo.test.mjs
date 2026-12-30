// @ts-check
/* Regressão da rodada 2 (Mac): o boot da aba Livre não pode esperar o
   catálogo (`GET /api/model`) nem a lista ao vivo do Zen (`casca_zen_ao_vivo`)
   para entregar o `initialData` e deixar a mesa pintar. No boot com tutor, a
   sessão livre só precisa alocar o caminho nativo (`newSession` com
   `alocarCaminho`); a espera do catálogo/Zen é de conect/seletor, não do
   boot. O segundo caso prova a mesa sem tutor: sem motor, o init resolve
   com o caminho `free-session:` sem chamar nada do tutor. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

/** Promessa que nunca resolve (simula o GET /api/model ou o Zen pendentes). */
const pendente = () => new Promise(() => {});

/**
 * Carrega uma instância limpa do shim com a casca em modo Livre.
 * @param {{sufixo: string, tutorLigado: boolean}} opcoes
 */
async function carregarBootLivre({sufixo, tutorLigado}) {
  const chamadas = [];
  globalThis.window = globalThis;
  globalThis.__summaB7 = {ajudantes, nucleos};
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-boot-${sufixo}`, estadoJson: null, pdf: null, medir: false,
          livre: true, tutorFake: tutorLigado, tutorReal: false,
          tutorBinario: tutorLigado ? '/fake/opencode' : '',
        };
      }
      if (comando === 'casca_zen_ao_vivo') return pendente();
      if (comando === 'casca_tutor_http') {
        if (args?.metodo === 'GET' && args?.rota === '/api/model') return pendente();
        if (args?.metodo === 'POST' && args?.rota === '/api/session') {
          let pedido = {};
          try { pedido = args.corpo ? JSON.parse(args.corpo) : {}; } catch { pedido = {}; }
          return {status: 200, payload: {data: {id: pedido.id || 'ses_sumnativo-free'}}};
        }
        return {status: 200, payload: {data: {id: 'ses_sumnativo-free'}}};
      }
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
      if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-boot-${sufixo}/runtime/opencode-workspaces/${args.id}`;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?boot-catalogo-${sufixo}`);
  return {desk: globalThis.window.desk, chamadas};
}

/** Resolve `promessa` ou falha com o rótulo se ela não resolver em `ms`. */
async function comPrazo(promessa, ms, rotulo) {
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  try {
    return await Promise.race([
      promessa,
      new Promise((_, rejeitar) => {
        timer = setTimeout(() => rejeitar(new Error(`tempo esgotado após ${ms} ms esperando ${rotulo}`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

test('boot Livre com tutor não espera GET /api/model nem Zen: init entrega os dados da mesa', async () => {
  const {desk, chamadas} = await carregarBootLivre({sufixo: 'com-tutor', tutorLigado: true});
  const dados = await comPrazo(desk.init(), 1000, 'desk.init() livre com catálogo/Zen pendentes');
  assert.equal(dados.courseId, 'mesa-free');
  assert.equal(dados.state.courseId, 'mesa-free');
  assert.deepEqual(dados.state.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''});
  assert.match(String(dados.session), /\/conversations\/opencode-[0-9a-f-]{36}\.json$/, 'sessão = caminho absoluto do descritor, como a fiel');
  const leiturasCatalogo = chamadas.filter(([c, a]) => c === 'casca_tutor_http' && a?.metodo === 'GET' && a?.rota === '/api/model');
  assert.equal(leiturasCatalogo.length, 0, 'boot livre não deve chamar GET /api/model antes de entregar a mesa');
});

test('boot Livre sem tutor entrega a mesa com caminho free-session e não chama o tutor', async () => {
  const {desk, chamadas} = await carregarBootLivre({sufixo: 'sem-tutor', tutorLigado: false});
  const dados = await comPrazo(desk.init(), 1000, 'desk.init() livre sem tutor');
  assert.equal(dados.courseId, 'mesa-free');
  assert.deepEqual(dados.state.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''});
  assert.match(String(dados.session), /^free-session:/);
  assert.ok(!chamadas.some(([c]) => c === 'casca_tutor_http' || c === 'casca_tutor_subir'), 'sem tutor o boot não chama HTTP nem sobe a ponte');
});
