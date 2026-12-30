// @ts-check
/* Boot com diário de promoção aberto: o estado que o diário restaurou entra no
   app pela mesma limpeza da carga normal. Sem isso, um caderno que o boot não
   autorizou voltava pelo backup, e a memória antiga regravava o arquivo. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const TOKEN = 'b'.repeat(32);
const PLANO = {
  status: 'prepared', token: TOKEN, folderName: 'Fisica', folderPath: '/pai/Fisica', parentDir: '/pai',
  stagingPath: `/pai/.mesa-free-staging-${TOKEN}`, materials: [], at: '2026-01-01T12:00:00.000Z', courseId: '', courseName: '',
};
const LIVRE = {activeId: 's1', sessions: {}, workspaces: {s1: {
  version: 2, id: 's1', title: 'Sessão livre', draft: '', nativePath: 'free-session:s1', materials: [], promotion: PLANO, rev: 1,
  createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z',
}}};
const DA_PROMOCAO = {courseId: 'curso-1', activeCourseId: 'curso-1', draft: 'da promoção', free: LIVRE};
const DO_BACKUP = {
  courseId: 'curso-b1', activeCourseId: 'curso-b1', draft: 'antes', free: LIVRE, chatWidth: 'texto inválido',
  study: {title: 'Caderno', xopp: '/fora/nao-autorizado.xopp'},
};

/** Invoke falso de um boot com um diário em `applying`. */
function criarRustFalso() {
  let estado = JSON.stringify(DA_PROMOCAO);
  let diarios = [{token: TOKEN, journal: {fase: 'applying', registro: {sessaoId: 's1', courseId: 'curso-1', plano: PLANO}}}];
  /** @type {Record<string, (args: any) => unknown>} */
  const comandos = {
    casca_config: () => ({dir: '/iso', medir: false, pdf: null, livre: false, estadoJson: estado}),
    casca_gravar_estado: ({estadoJson}) => { estado = estadoJson; return null; },
    casca_livre_diarios_listar: (args) => {
      assert.deepEqual(Object.keys(args), [], 'listar diários não recebe dirCasca nem argumento');
      return diarios;
    },
    casca_livre_diario_restaurar: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'restaurar recebe só token');
      assert.equal(args.token, TOKEN);
      estado = JSON.stringify(DO_BACKUP);
      return null;
    },
    casca_livre_diario_concluir: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'concluir recebe só token');
      assert.equal(args.token, TOKEN);
      diarios = [];
      return null;
    },
    casca_livre_promover_listar: (args) => {
      assert.deepEqual(Object.keys(args), [], 'listar planos não recebe caminho nem token');
      return [];
    },
    casca_livre_promover_legado: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'legado recebe só token');
      assert.equal(args.token, TOKEN);
      return {estado: 'existente'};
    },
    casca_livre_promover_desfazer: (args) => {
      if (args.conferir) return true;
      assert.deepEqual(Object.keys(args), ['token'], 'desfazer recebe só token');
      assert.equal(args.token, TOKEN);
      return true;
    },
    casca_livre_promover_esquecer: (args) => {
      assert.deepEqual(Object.keys(args), ['token'], 'esquecer recebe só token');
      assert.equal(args.token, TOKEN);
      return null;
    },
    casca_xopp_canonico: () => null,
    casca_caminho_real: ({caminho}) => caminho,
  };
  return {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando.startsWith('casca_livre_diario')) {
        assert.ok(!('dirCasca' in args), `${comando}: dirCasca não existe no contrato`);
        assert.ok(!JSON.stringify(args).includes('"caminho"'), `${comando}: caminho livre não existe no contrato do diário`);
      }
      return comandos[comando]?.(args);
    },
    estadoGravado: () => JSON.parse(estado),
  };
}

test('boot: estado restaurado pelo diário entra limpo e não volta ao da promoção', async () => {
  const rust = criarRustFalso();
  const global = /** @type {any} */ (globalThis);
  global.__summaB7 = {nucleos, ajudantes};
  global.window = globalThis;
  global.location = {search: '', href: 'tauri://localhost/casca.html'};
  global.__TAURI__ = {event: {listen: async () => () => {}}};
  global.__TAURI_INTERNALS__ = {invoke: rust.invoke};
  await import('../casca-real/shim-boot.mjs?recuperacao-boot');
  const inicial = await global.window.desk.init();
  assert.equal(inicial.state.draft, 'antes');
  assert.equal(inicial.state.study.xopp, '', 'caderno que o Rust não reconhece não volta pelo backup');
  const gravado = rust.estadoGravado();
  assert.equal(gravado.courseId, 'curso-b1');
  assert.equal(gravado.study.xopp, '', 'nem volta ao disco');
  assert.equal(typeof gravado.chatWidth, 'number', 'campo inválido do backup é saneado');
  assert.equal(gravado.free.workspaces.s1.promotion, null);
});
