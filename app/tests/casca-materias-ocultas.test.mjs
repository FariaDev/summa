// @ts-check
/* Matérias ocultas no formato da 1.5.3 (`hiddenCourses: [{id, path}]`):
   - normalize/withHiddenCourses/hiddenCoursesAfterSave/coursesPreservedAfterSave
     espelham `desk/config.cjs:192-214` e `desk/courses.cjs:147-245` (o núcleo
     é `casca-real/src/generated/config.core.js` e `courses.core.js`);
   - o fixture `fixtures/materias-ocultas/config-153.json` foi gerado pelo
     código REAL da v1.5.3 com `normalize`/`withHiddenCourses` (dados
     sintéticos) e cisalha fixos: `id/path` aparados e itens vazios fora;
   - o porte não descobre o cofre (`<vault>/Courses/<matéria>/_state.md`); a
     parte de ocultas de `mergeCourses` é provada com uma lista de descobertas
     injetada, sem criar descoberta no produto.
   Tudo com dados inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as configShim from '../casca-real/config-shim.mjs';
import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';

const {normalizarConfig, cursosVisiveisConfig, hiddenCoursesAfterSave, coursesPreservedAfterSave, withHiddenCourses} = configShim;
const CONFIG_153 = JSON.parse(fs.readFileSync(new URL('./fixtures/materias-ocultas/config-153.json', import.meta.url), 'utf8'));

const A = {id: 'A', name: 'A', path: '/v/A'};
const B = {id: 'B', name: 'B', path: '/v/B'};

/**
 * Fábrica real dos métodos de config sobre disco em memória e invoke fake.
 * `caminhos_cursos_existentes` vem do `casca_config_ler` como no Rust real:
 * os caminhos fora de `pastasAusentes` existem.
 * @param {{configInicial?: Record<string, any> | null, plataforma?: string, pastasAusentes?: string[]}} [opcoes]
 */
function montarFabrica({configInicial = null, plataforma = 'darwin', pastasAusentes = []} = {}) {
  let configDisco = configInicial ? JSON.parse(JSON.stringify(configInicial)) : null;
  /** @type {Record<string, any>} */
  const bookmarks = {};
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  /** @type {Record<string, any>} */
  let estado = {};
  const deps = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config_ler') {
        const caminhos = (Array.isArray(configDisco?.courses) ? configDisco.courses : [])
          .map((/** @type {any} */ c) => c?.path)
          .filter((/** @type {any} */ p) => typeof p === 'string' && p && !pastasAusentes.includes(p));
        return {
          existe: configDisco != null,
          config: configDisco,
          vault_existe: configDisco != null,
          caminhos_cursos_existentes: caminhos,
        };
      }
      if (comando === 'casca_config_gravar') {
        configDisco = JSON.parse(args.configJson);
        return {ok: true};
      }
      if (comando === 'casca_bookmarks_ler') return bookmarks;
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
    dirCasca: () => '/tmp/casca-sintetica-ocultas',
    lerConfigCasca: async () => ({virgem: false, dir: '/tmp/casca-sintetica-ocultas'}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    idiomaAtual: () => 'pt-BR',
    definirIdioma: () => {},
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async (/** @type {any} */ salvo) => ({
      needsSetup: false, courseId: 'curso-b1', courses: [{id: 'curso-b1'}], state: salvo, config: {},
    }),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
    plataforma: () => plataforma,
  };
  const fabrica = criarMetodosConfig(/** @type {any} */ (deps));
  return {fabrica, logs, discoAtual: () => configDisco};
}

/** O formulário das Configurações (`readSettingsForm` fiel): sem hiddenCourses. */
function formularioConfig(/** @type {any} */ info, /** @type {any[]} */ cursos) {
  const cfg = info.config;
  const cores = new Map((Array.isArray(cfg.courses) ? cfg.courses : []).map((/** @type {any} */ c) => [c.id, c.color]));
  return {
    vaultPath: cfg.vaultPath,
    runtimePath: cfg.runtimePath,
    piPath: cfg.piPath,
    claudePath: cfg.claudePath,
    xournalPath: cfg.xournalPath,
    opencodePath: cfg.opencodePath,
    courses: cursos.map((/** @type {any} */ c) => ({id: c.id, name: c.name, path: c.path, ...(cores.get(c.id) ? {color: cores.get(c.id)} : {})})),
    desk: cfg.desk,
  };
}

test('fixture real 1.5.3: abrir no porte e salvar sem mudar devolve a mesma lista de ocultas', async () => {
  const {fabrica, logs, discoAtual} = montarFabrica({configInicial: CONFIG_153});
  const info = await fabrica.metodos.getConfig();
  assert.deepEqual(info.config.hiddenCourses, CONFIG_153.hiddenCourses, 'objetos da 1.5.3 preservados no getConfig');
  assert.deepEqual(info.visibleCourses.map((/** @type {any} */ c) => c.id), ['calculo-sintetico']);
  assert.deepEqual(info.courses.map((/** @type {any} */ c) => c.id), ['mesa-free', 'calculo-sintetico']);
  const formulario = formularioConfig(info, info.visibleCourses);
  const salvo = await fabrica.metodos.saveConfig(formulario);
  assert.deepEqual(salvo.config.hiddenCourses, CONFIG_153.hiddenCourses, 'a lista não se perde no Salvar');
  assert.deepEqual(discoAtual()?.hiddenCourses, CONFIG_153.hiddenCourses, 'config.json gravado mantém a mesma lista');
  /* Nada mudou na lista: só a linha de salvar da 1.5.3. */
  assert.deepEqual(logs, [{area: 'config', level: 'info', msg: 'configurações salvas'}]);
});

test('backup da 1.5.3 restaurado: abrir no porte e salvar mantém as ocultas do backup', async () => {
  /* `configRestaurada` é o arquivo que a própria 1.5.3 deixa; o teste Rust
     `restauracao_153_testes.rs` prova que o porte grava os mesmos bytes. */
  const backup = JSON.parse(fs.readFileSync(new URL('./fixtures/materias-ocultas/backup-153.json', import.meta.url), 'utf8'));
  const restaurada = JSON.parse(backup.configRestaurada);
  assert.equal(restaurada.hiddenCourses.length, 2, 'fixture com duas ocultas');
  const {fabrica, discoAtual} = montarFabrica({configInicial: restaurada});
  const info = await fabrica.metodos.getConfig();
  assert.deepEqual(info.config.hiddenCourses, restaurada.hiddenCourses);
  await fabrica.metodos.saveConfig(formularioConfig(info, info.visibleCourses));
  assert.deepEqual(discoAtual()?.hiddenCourses, restaurada.hiddenCourses);
});

test('1.5.3 #516: salvar retirando matéria entra nas ocultas, devolver sai e log só quando muda', () => {
  const base = normalizarConfig({courses: [A, B]});
  const logs = [];
  const salvo = withHiddenCourses(base.courses, base.hiddenCourses, normalizarConfig({courses: [A]}),
    (area, linha) => logs.push([area, linha]), base.courses, 'darwin');
  assert.deepEqual(salvo.hiddenCourses, [{id: 'B', path: '/v/B'}], 'a removida entra na lista');
  assert.deepEqual(salvo.courses.map((/** @type {any} */ c) => c.id), ['A'], 'o formulário manda nas linhas visíveis');
  assert.deepEqual(logs, [['config', 'matérias ocultas: B']], 'uma linha de diário quando a lista muda');
  const logsSemMudar = [];
  const semMudar = withHiddenCourses(salvo.courses, salvo.hiddenCourses, normalizarConfig({courses: [A]}),
    (area, linha) => logsSemMudar.push([area, linha]), salvo.courses, 'darwin');
  assert.deepEqual(semMudar.hiddenCourses, salvo.hiddenCourses);
  assert.deepEqual(logsSemMudar, [], 'sem mudança na lista, sem linha de diário');
});

test('1.5.3 #516/#665: ocultas casam por id OU caminho, barra final normalizada e plataforma', () => {
  const semId = {id: '', path: '/v/B'};
  const hidden = hiddenCoursesAfterSave(normalizarConfig({courses: [A, B]}), [A], 'darwin');
  assert.deepEqual(hidden, [{id: 'B', path: '/v/B'}]);
  assert.deepEqual(
    hiddenCoursesAfterSave(normalizarConfig({courses: [], hiddenCourses: hidden}), [{id: 'outro', name: 'Outro', path: '/v/B'}], 'darwin'),
    [], 'reexibir por caminho tira a oculta',
  );
  assert.deepEqual(
    hiddenCoursesAfterSave(normalizarConfig({courses: [], hiddenCourses: hidden}), [{id: 'B', name: 'B', path: '/v/B-novo'}], 'darwin'),
    [], 'reexibir por id tira a oculta',
  );
  assert.deepEqual(
    hiddenCoursesAfterSave(normalizarConfig({courses: [{id: 'B', name: 'B', path: '/v/B/'}]}), [], 'darwin'),
    [{id: 'B', path: '/v/B'}], 'barra final sai do caminho da oculta',
  );
  assert.deepEqual(
    hiddenCoursesAfterSave(normalizarConfig({courses: [], hiddenCourses: [{id: 'B', path: '/v/B'}]}), [{id: 'B', name: 'B', path: '/v/B/'}], 'darwin'),
    [], 'a volta com barra final casa com a oculta normalizada',
  );
  /* Descrita como descoberta (o porte não descobre o cofre): id/caminho dobrados
     em darwin/win32, exatos no Linux. */
  const cfgMinuscula = normalizarConfig({hiddenCourses: [{id: 'calculus i', path: '/v/calculus i'}]});
  const descoberto = [{id: 'Calculus I', name: 'Cálculo', path: '/v/Calculus I'}];
  assert.deepEqual(cursosVisiveisConfig(cfgMinuscula, 'darwin', descoberto).map((/** @type {any} */ c) => c.id), [], 'darwin dobra caixa');
  assert.deepEqual(cursosVisiveisConfig(cfgMinuscula, 'win32', descoberto).map((/** @type {any} */ c) => c.id), [], 'win32 dobra caixa');
  assert.deepEqual(cursosVisiveisConfig(cfgMinuscula, 'linux', descoberto).map((/** @type {any} */ c) => c.id), ['Calculus I'], 'linux casa exato');
  const cfgNfd = normalizarConfig({hiddenCourses: [{id: 'Cálculo I', path: '/v/Cálculo I'}]});
  const idNfd = 'Cálculo I'.normalize('NFD');
  const nfd = [{id: idNfd, name: 'Cálculo', path: '/v/Cálculo I'.normalize('NFD')}];
  assert.deepEqual(cursosVisiveisConfig(cfgNfd, 'darwin', nfd).map((/** @type {any} */ c) => c.id), [], 'NFC casa com NFD pela dobra');
  assert.deepEqual(cursosVisiveisConfig(cfgNfd, 'linux', nfd).map((/** @type {any} */ c) => c.id), [idNfd], 'no linux NFC x NFD não dobra');
  assert.deepEqual(
    cursosVisiveisConfig(normalizarConfig({hiddenCourses: [{id: 'Outro id', path: '/v/B/'}]}), 'darwin', [B]).map((/** @type {any} */ c) => c.id),
    [], 'caminho com barra final no oculto casa a descoberta normalizada',
  );
  /* Config explícito vence a oculta (objeto novo ou texto legado do porte). */
  const explicito = normalizarConfig({courses: [{id: 'Calculus I', name: 'Calc', path: '/v/calc'}], hiddenCourses: [{id: 'calculus i', path: '/v/calc'}]});
  assert.deepEqual(cursosVisiveisConfig(explicito, 'darwin').map((/** @type {any} */ c) => c.id), ['Calculus I']);
  const explicitoLegado = normalizarConfig({courses: [{id: 'B', name: 'B', path: '/v/B'}], hiddenCourses: ['B']});
  assert.deepEqual(cursosVisiveisConfig(explicitoLegado, 'darwin').map((/** @type {any} */ c) => c.id), ['B']);
});

test('1.5.3 #665-1/#706-2: ocultas inválidas, lista ausente e preservação de pasta ausente/plataforma', () => {
  assert.deepEqual(normalizarConfig({}).hiddenCourses, [], 'config antigo não ganha ocultas');
  assert.deepEqual(
    normalizarConfig({hiddenCourses: [{id: '', path: ''}, {id: '  A  ', path: '  /v/A  '}, null, 7, {path: '  /v/B  '}, {id: ' C '}]}).hiddenCourses,
    [{id: 'A', path: '/v/A'}, {id: '', path: '/v/B'}, {id: 'C', path: ''}],
    'campos aparados, id/path opcionais e registros vazios fora',
  );
  assert.deepEqual(
    normalizarConfig({hiddenCourses: ['  Legada  ', '', 'Outra']}).hiddenCourses,
    [{id: 'Legada', path: ''}, {id: 'Outra', path: ''}],
    'texto legado do porte vira {id, path:""}',
  );

  const saved = [{...A, name: 'A'}, {id: 'fisica', name: 'Física', path: '/v/disco-externo/Fisica'}];
  const visible = [A];
  const incoming = normalizarConfig({courses: [A]});
  const logs = [];
  const preservado = withHiddenCourses(visible, [], incoming, (area, linha) => logs.push([area, linha]), saved, 'darwin');
  assert.deepEqual(preservado.courses, [A, saved[1]], 'a matéria de pasta ausente continua no config');
  assert.deepEqual(preservado.hiddenCourses, [], 'a ausente nunca vira oculta');
  assert.deepEqual(logs, [['config', 'matérias com pasta ausente preservadas no config: fisica']]);
  const preservado2 = withHiddenCourses(visible, [], incoming, () => {}, preservado.courses, 'darwin');
  assert.deepEqual(preservado2.courses.map((/** @type {any} */ c) => c.id), ['A', 'fisica'], 'salvar de novo não duplica');

  /* #706-2: no Linux `bio` e `Bio` são matérias diferentes; no darwin/win32 dobram. */
  const bioSalva = [{id: 'bio', name: 'bio', path: '/fora/bio'}];
  const bioVisivel = [{id: 'Bio', name: 'Bio', path: '/vault/Courses/Bio'}];
  assert.deepEqual(coursesPreservedAfterSave(bioSalva, bioVisivel, [], 'linux').map((/** @type {any} */ c) => c.id), ['bio']);
  assert.deepEqual(coursesPreservedAfterSave(bioSalva, bioVisivel, [], 'darwin').map((/** @type {any} */ c) => c.id), []);
  assert.deepEqual(coursesPreservedAfterSave(bioSalva, bioVisivel, [], 'win32').map((/** @type {any} */ c) => c.id), []);

  /* Re-adicionar com outro id, mesmo path: a linha do formulário vence, sem duplicar. */
  const formReadd = normalizarConfig({courses: [A, {id: 'Física', name: 'Re-adicionada', path: saved[1].path}]});
  const salvoReadd = withHiddenCourses([A], [], formReadd, () => {}, saved, 'darwin');
  assert.deepEqual(salvoReadd.courses, [A, {id: 'Física', name: 'Re-adicionada', path: saved[1].path}]);
});

test('salvar nas Configurações pelo host: retirar entra, voltar sai e pasta ausente fica no config', async () => {
  const configBase = normalizarConfig({courses: [A, B]});
  const {fabrica, logs} = montarFabrica({configInicial: configBase});
  let info = await fabrica.metodos.getConfig();
  await fabrica.metodos.saveConfig(formularioConfig(info, [info.visibleCourses[0]]));
  assert.deepEqual((await fabrica.metodos.getConfig()).config.hiddenCourses, [{id: 'B', path: '/v/B'}]);
  assert.deepEqual(logs.map((l) => l.msg), ['matérias ocultas: B', 'configurações salvas']);
  logs.length = 0;
  info = await fabrica.metodos.getConfig();
  await fabrica.metodos.saveConfig(formularioConfig(info, [A, B]));
  assert.deepEqual((await fabrica.metodos.getConfig()).config.hiddenCourses, []);
  assert.deepEqual(logs.map((l) => l.msg), ['matérias ocultas: nenhuma', 'configurações salvas']);
  logs.length = 0;
  info = await fabrica.metodos.getConfig();
  await fabrica.metodos.saveConfig(formularioConfig(info, [A, B]));
  assert.deepEqual(logs.map((l) => l.msg), ['configurações salvas'], 'sem mudança de lista, sem linha de ocultas');

  const ausente = {id: 'fisica', name: 'Física', path: '/v/disco-externo/Fisica'};
  const configAusente = normalizarConfig({courses: [A, ausente]});
  const fluxoAusente = montarFabrica({configInicial: configAusente, pastasAusentes: [ausente.path]});
  const infoAusente = await fluxoAusente.fabrica.metodos.getConfig();
  assert.deepEqual(infoAusente.visibleCourses.map((/** @type {any} */ c) => c.id), ['A'], 'pasta ausente não vira linha do formulário');
  assert.deepEqual(infoAusente.courses.map((/** @type {any} */ c) => c.id), ['mesa-free', 'A'], 'e não aparece na lista de matérias');
  await fluxoAusente.fabrica.metodos.saveConfig(formularioConfig(infoAusente, [infoAusente.visibleCourses[0]]));
  const relido = await fluxoAusente.fabrica.metodos.getConfig();
  assert.deepEqual(relido.config.courses, configAusente.courses, 'a matéria de pasta ausente continua no config.json');
  assert.deepEqual(relido.config.hiddenCourses, [], 'não vira oculta: nunca foi removida');
  assert.deepEqual(fluxoAusente.logs.map((l) => l.msg), [
    'matérias com pasta ausente preservadas no config: fisica',
    'configurações salvas',
  ]);
});

test('config antiga do porte com textos: lê como {id, path:""} e grava sempre no formato da 1.5.3', async () => {
  const legado = {
    ...CONFIG_153,
    hiddenCourses: ['  Fisica Legada  ', {id: '  objeto  ', path: '  /v/objeto  '}, '', {id: '', path: ''}, 7],
  };
  const {fabrica, discoAtual} = montarFabrica({configInicial: legado});
  const info = await fabrica.metodos.getConfig();
  const esperado = [{id: 'Fisica Legada', path: ''}, {id: 'objeto', path: '/v/objeto'}];
  assert.deepEqual(info.config.hiddenCourses, esperado);
  await fabrica.metodos.saveConfig(formularioConfig(info, info.visibleCourses));
  assert.deepEqual(discoAtual()?.hiddenCourses, esperado, 'gravação sai com objetos aparados');
});
