// @ts-check
/* B.6: normalização fiel da config (keepSaved, teto de cursos, limites),
   `needsSetup`, favoritos, presets de layout e a fábrica sobre um invoke
   fake — o modo legado (sem config.json) e o modo config (disco isolado). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  cursosVisiveisConfig, modificarFavoritosConfig, modificarLojaPresetsConfig,
  normalizarConfig, normalizarFavoritoConfig, nomePresetConfig,
  normalizarLayoutPresetConfig, normalizarPresetConfig, precisaDeSetupConfig,
  sanitizarLojaPresetsConfig,
} from '../casca-real/config-shim.mjs';
import {criarMetodosConfig, escolherPdfPreferidoMetodos} from '../casca-real/config-metodos.mjs';
import {decidirTecla, normalizarInitTecla} from '../casca-real/atalhos-shim.mjs';

test('normalizarConfig: vazio limpa o executavel (volta ao automatico)', () => {
  const guardada = {opencodePath: '/opt/opencode', xournalPath: '', piPath: '', claudePath: ''};
  const normalizada = normalizarConfig({opencodePath: ''}, {guardada});
  assert.equal(normalizada.opencodePath, '');
});

test('normalizarConfig: caminho nao entregue e diferente do salvo volta ao salvo', () => {
  const guardada = {opencodePath: '/opt/opencode', xournalPath: '', piPath: '', claudePath: ''};
  const normalizada = normalizarConfig({opencodePath: '/digitado/opencode'}, {guardada});
  assert.equal(normalizada.opencodePath, '/opt/opencode');
});

test('normalizarConfig aceita executavel recem-pickado mesmo sem estar salvo', () => {
  const entregues = new Set(['/novo/opencode']);
  const normalizada = normalizarConfig({opencodePath: '/novo/opencode'}, {guardada: {}, entregues});
  assert.equal(normalizada.opencodePath, '/novo/opencode');
});

test('normalizarConfig descarta executavel velho nao entregue e nao salvo', () => {
  const normalizada = normalizarConfig({opencodePath: '/velho/opencode'}, {guardada: {}, entregues: new Set()});
  assert.equal(normalizada.opencodePath, '');
});

test('normalizarConfig sem guardada (leitura) preserva executaveis salvos e autodetectados', () => {
  const lida = normalizarConfig({
    xournalPath: '/usr/bin/xournalpp', opencodePath: '/opt/opencode', claudePath: '/opt/claude',
  }, {});
  assert.equal(lida.xournalPath, '/usr/bin/xournalpp');
  assert.equal(lida.opencodePath, '/opt/opencode');
  assert.equal(lida.claudePath, '/opt/claude');
});

test('normalizarConfig nao injeta curso nenhum e nao corta a lista', () => {
  const vazia = normalizarConfig({courses: []}, {});
  assert.deepEqual(vazia.courses, []);
  const muitas = Array.from({length: 60}, (_, i) => ({id: `c-${i}`, name: `Curso ${i}`, path: `/tmp/c${i}`}));
  assert.equal(normalizarConfig({courses: muitas}, {}).courses.length, 60);
  const semId = normalizarConfig({courses: [{name: 'Cálculo', path: '/tmp/mats/calculo-1'}]}, {});
  assert.equal(semId.courses[0].id, 'calculo-1');
  const windows = normalizarConfig({courses: [{name: 'Física', path: 'C:\\Users\\ana\\cursos\\Physics I'}]}, {});
  assert.equal(windows.courses[0].id, 'physics-i');
});

test('normalizarConfig limita paineis a dois e mescla com os padroes fieis', () => {
  const normalizada = normalizarConfig({
    desk: {panels: [{label: 'A', prefer: ['Lim']}, {label: 'B', toggle: 'X'}, {label: 'C'}]},
  }, {});
  assert.equal(normalizada.desk.panels.length, 2);
  assert.deepEqual(normalizada.desk.panels[0], {label: 'A', prefer: ['Lim'], toggle: ''});
  assert.deepEqual(normalizada.desk.panels[1], {label: 'B', prefer: ['Formul'], toggle: 'X'});
  const padrao = normalizarConfig({}, {});
  assert.deepEqual(padrao.desk.panels, [
    {label: 'Enunciado', prefer: ['Limites'], toggle: ''},
    {label: 'Formulário & apoio', prefer: ['Formul'], toggle: 'Formulário'},
  ]);
});

test('needsSetup fiel: sem cofre utilizavel E sem materia nenhuma', () => {
  assert.equal(precisaDeSetupConfig({vaultPath: '', courses: []}, false), true);
  assert.equal(precisaDeSetupConfig({vaultPath: '/tmp/v', courses: []}, true), false);
  assert.equal(precisaDeSetupConfig({
    vaultPath: '', courses: [{id: 'latin', name: 'Latin', path: '/tmp/l'}],
  }, false), false);
  assert.equal(precisaDeSetupConfig({
    vaultPath: '', courses: [{id: 'c', name: 'Mat', path: '/tmp/m'}],
  }, false), false);
});

test('cursos visiveis: config explicito vence a oculta; oculta casa descoberta por id ou caminho', () => {
  const config = {
    courses: [{id: 'a', name: 'A', path: '/a'}, {id: 'b', name: 'B', path: '/b'}],
    hiddenCourses: ['b'],
  };
  assert.deepEqual(cursosVisiveisConfig(config).map((c) => c.id), ['a', 'b']);
  assert.deepEqual(cursosVisiveisConfig({
    courses: [], hiddenCourses: [{id: 'b', path: '/b'}],
  }, 'darwin', [{id: 'b', name: 'B', path: '/b'}]).map((c) => c.id), []);
});

test('favoritos: add deduplica por nome+caminho, remove por item, teto 200', () => {
  const fav = {name: 'Limites', path: '/x.pdf', page: 3};
  const uma = modificarFavoritosConfig([], {mode: 'add', item: fav});
  assert.equal(uma.length, 1);
  const deNovo = modificarFavoritosConfig(uma, {mode: 'add', item: fav});
  assert.equal(deNovo.length, 1);
  const removido = modificarFavoritosConfig(uma, {mode: 'remove', item: fav});
  assert.equal(removido.length, 0);
  const cheio = Array.from({length: 200}, (_, i) => ({name: `F${i}`, path: `/x${i}.pdf`, page: 1}));
  const estoura = modificarFavoritosConfig(cheio, {mode: 'add', item: fav});
  assert.equal(estoura.length, 200);
  assert.equal(normalizarFavoritoConfig({path: '', page: 1}), null);
  assert.equal(normalizarFavoritoConfig({name: 'A', path: '/a.pdf', page: 0}), null);
});

function depsPresets() {
  return {
    invoke: async () => undefined, registrarReal: () => {}, registrarChamada: () => {},
    dirCasca: () => '/tmp/casca', lerConfigCasca: async () => ({}),
    lerEstado: () => ({}), aplicarEstado: async () => {}, idiomaAtual: () => 'pt-BR',
    definirIdioma: () => {}, tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async (estado) => ({state: estado}), comMetaTutor: async (d) => d,
    fatosTutor: () => ({ligado: false, binario: ''}), capturarAtiva: () => false,
  };
}

const LAYOUT_VALIDO = {
  chatWidth: 420, calcHeight: 240, pdfSplit: 0.5,
  chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: [true],
};

test('presets: upsert novo gera id, rename e delete por id', () => {
  const deps = depsPresets();
  const criado = modificarLojaPresetsConfig(deps, {version: 1, presets: []}, {
    action: 'upsert', preset: {name: '  Minha view  ', layout: LAYOUT_VALIDO},
  });
  assert.equal(criado.ok, true);
  assert.match(criado.preset.id, /^p-/);
  assert.equal(criado.preset.name, 'Minha view');
  assert.equal(criado.preset.builtin, false);
  const renomeado = modificarLojaPresetsConfig(deps, criado.store, {
    action: 'rename', id: criado.preset.id, name: 'Outra',
  });
  assert.equal(renomeado.ok, true);
  assert.equal(renomeado.preset.name, 'Outra');
  const apagado = modificarLojaPresetsConfig(deps, renomeado.store, {action: 'delete', id: criado.preset.id});
  assert.equal(apagado.ok, true);
  assert.equal(apagado.store.presets.length, 0);
});

test('presets: layout invalido e teto de 24 rejeitam com erro do catalogo', () => {
  const deps = depsPresets();
  const invalido = modificarLojaPresetsConfig(deps, [], {action: 'upsert', preset: {name: 'X', layout: {foo: 1}}});
  assert.equal(invalido.ok, false);
  assert.match(invalido.error, /inválido/i);
  const cheio = {
    version: 1,
    presets: Array.from({length: 24}, (_, i) => ({id: `p-x${i}`, name: `V${i}`, layout: LAYOUT_VALIDO, builtin: false})),
  };
  const estoura = modificarLojaPresetsConfig(deps, cheio, {action: 'upsert', preset: {name: 'Nova', layout: LAYOUT_VALIDO}});
  assert.equal(estoura.ok, false);
  assert.match(estoura.error, /24/);
  assert.equal(normalizarLayoutPresetConfig({...LAYOUT_VALIDO, minimized: [true, false, true]}), null);
  assert.equal(normalizarLayoutPresetConfig({...LAYOUT_VALIDO, chatWidth: 9999}).chatWidth, 700);
  assert.equal(normalizarPresetConfig({id: 'mesa-leitura', name: 'X', layout: LAYOUT_VALIDO}), null);
  assert.equal(nomePresetConfig('  abc  ').length, 3);
});

test('presets: erro sai em ingles quando o idioma corrente e en', () => {
  const deps = {...depsPresets(), idiomaAtual: () => 'en'};
  const resultado = modificarLojaPresetsConfig(deps, [], {action: 'frobnicate'});
  assert.equal(resultado.ok, false);
  assert.match(resultado.error, /Unknown layout action/);
});

/**
 * Dependências falsas da fábrica de métodos, com disco em memória.
 * @param {Record<string, unknown>} [sobrescrever]
 */
export function depsFalsosMetodos(sobrescrever = {}) {
  /** @type {Record<string, unknown>} */
  const disco = {config: null, bookmarks: {}};
  /** @type {Record<string, any>} */
  let estado = {theme: 'dark'};
  const chamadasInvoke = [];
  const deps = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      chamadasInvoke.push([comando, args]);
      if (comando === 'casca_config_ler') {
        return {existe: disco.config != null, config: disco.config, vault_existe: disco.config != null};
      }
      if (comando === 'casca_config_gravar') {
        disco.config = JSON.parse(args.configJson);
        return {ok: true};
      }
      if (comando === 'casca_bookmarks_ler') return disco.bookmarks;
      if (comando === 'casca_bookmarks_gravar') {
        disco.bookmarks = JSON.parse(args.storeJson);
        return {ok: true};
      }
      if (comando === 'casca_primeira_defaults') {
        return {dataFolder: '/tmp/casca-teste/Documents/Summa', obsidianVault: ''};
      }
      if (comando === 'casca_primeira_resolver') return {folder: args.paths[0], pdfs: []};
      if (comando === 'casca_primeira_preparar') return args.folder;
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
    registrarReal: () => {}, registrarChamada: () => {},
    dirCasca: () => '/tmp/casca-teste',
    lerConfigCasca: async () => ({virgem: true, dir: '/tmp/casca-teste'}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    idiomaAtual: () => /** @type {any} */ (estado.uiLanguage) === 'en' ? 'en' : 'pt-BR',
    definirIdioma: (/** @type {string} */ novo) => { estado.uiLanguage = novo; },
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async (/** @type {any} */ salvo) => ({
      needsSetup: false, courseId: 'curso-b1', courses: [{id: 'curso-b1'}], state: salvo, config: {},
    }),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
    ...sobrescrever,
  };
  return {deps, disco, chamadasInvoke, estadoDe: () => estado};
}

test('fabrica legado: sem config.json isolado, o getConfig e o de B.1', async () => {
  const {deps} = depsFalsosMetodos({
    invoke: async () => undefined,
  });
  const fabrica = criarMetodosConfig(deps);
  const dados = await fabrica.metodos.getConfig();
  assert.equal(dados.needsSetup, false);
  assert.equal(dados.courseId, 'curso-b1');
});

test('fabrica virgem: needsSetup ate salvar cofre, e o save persiste no disco fake', async () => {
  const {deps, disco} = depsFalsosMetodos();
  const fabrica = criarMetodosConfig(deps);
  const inicial = await fabrica.metodos.getConfig();
  assert.equal(inicial.needsSetup, true);
  assert.deepEqual(inicial.courses.map((curso) => curso.id), ['mesa-free']);
  assert.deepEqual(inicial.visibleCourses, []);
  const salvado = await fabrica.metodos.saveConfig({
    ...inicial.config,
    vaultPath: '/tmp/cofre',
    courses: [{id: 'calculo', name: 'Cálculo I', path: '/tmp/mat/calc'}],
  });
  assert.equal(salvado.needsSetup, false);
  assert.equal(disco.config.vaultPath, '/tmp/cofre');
  assert.equal(disco.config.courses[0].id, 'calculo');
  const relido = await fabrica.metodos.getConfig();
  assert.equal(relido.courseId, 'calculo');
  assert.equal(relido.needsSetup, false);
});

test('B9#3: antes de criar a primeira matéria, o título vem da Livre no idioma da UI', async () => {
  for (const [uiLanguage, nomeLivre] of [['pt-BR', 'Livre'], ['en', 'Free']]) {
    const {deps} = depsFalsosMetodos({lerEstado: () => ({uiLanguage})});
    const dados = await criarMetodosConfig(deps).construirDadosIniciais();
    assert.equal(dados.needsSetup, true);
    assert.equal(dados.course, nomeLivre);
    assert.equal(dados.courseId, 'mesa-free');
    assert.deepEqual(dados.workspace, {kind: 'free', id: 'mesa-free'});
    assert.equal(dados.session, '');
  }
});

test('captureAvailable fiel 1.5.3: windowCaptureAvailable() || ambitusLinked(), independente do tutor', async () => {
  /* desk/src/boot-host.mts:239,244 e desk/course-state-host.cjs:267: o
     tutor desligado não zera o Conferir; só a soma janela/Ambitus decide. */
  const casos = [
    {fatos: {ligado: false, binario: ''}, janela: true, ambitus: false, esperado: true},
    {fatos: {ligado: false, binario: ''}, janela: false, ambitus: true, esperado: true},
    {fatos: {ligado: true, binario: '/opt/opencode'}, janela: false, ambitus: false, esperado: false},
    {fatos: {ligado: true, binario: '/opt/opencode'}, janela: true, ambitus: false, esperado: true},
  ];
  for (const caso of casos) {
    const {deps} = depsFalsosMetodos({
      fatosTutor: () => caso.fatos,
      capturarAtiva: () => caso.janela,
      ambitusLigado: () => caso.ambitus,
    });
    const dados = await criarMetodosConfig(deps).construirDadosIniciais();
    assert.deepEqual(
      {captureAvailable: dados.captureAvailable, windowCaptureAvailable: dados.windowCaptureAvailable, ambitusLinked: dados.ambitusLinked},
      {captureAvailable: caso.esperado, windowCaptureAvailable: caso.janela, ambitusLinked: caso.ambitus},
      `fatos=${JSON.stringify(caso.fatos)} janela=${caso.janela} ambitus=${caso.ambitus}`,
    );
  }
});

test('paleta: materia ativa real mantem a Livre em courses (allCourses fiel)', async () => {
  for (const [uiLanguage, nomeLivre] of [['pt-BR', 'Livre'], ['en', 'Free']]) {
    const {deps} = depsFalsosMetodos({lerEstado: () => ({uiLanguage})});
    const fabrica = criarMetodosConfig(deps);
    await fabrica.metodos.saveConfig({
      vaultPath: '/tmp/cofre',
      courses: [{id: 'calculo', name: 'Cálculo I', path: '/tmp/mat/calc'}],
    });
    const dados = await fabrica.construirDadosIniciais();
    assert.equal(dados.courseId, 'calculo', `ui=${uiLanguage}: matéria real ativa`);
    assert.deepEqual(dados.courses.map((curso) => curso.id), ['mesa-free', 'calculo'], `ui=${uiLanguage}: Livre à frente de courses`);
    assert.equal(dados.courses[0].kind, 'free', `ui=${uiLanguage}: kind da Livre`);
    assert.equal(dados.courses[0].name, nomeLivre, `ui=${uiLanguage}: nome da Livre no idioma da UI`);
    assert.equal(dados.courses[0].path, '', `ui=${uiLanguage}: path vazio da Livre`);
    /* A paleta monta a seção Matérias de `courses` pulando só a ativa:
       sem a Livre no payload ela some com matéria real ativa. */
    assert.deepEqual(
      dados.courses.filter((curso) => curso.id !== dados.courseId).map((curso) => curso.id),
      ['mesa-free'],
      `ui=${uiLanguage}: item da paleta para a matéria não ativa`,
    );
    assert.deepEqual(dados.visibleCourses.map((curso) => curso.id), ['calculo'], `ui=${uiLanguage}: visibleCourses só com reais`);
    assert.deepEqual(dados.config.courses.map((curso) => curso.id), ['calculo'], `ui=${uiLanguage}: config.courses só com reais`);
  }
});

test('paleta: Livre ativa nao duplica a entrada livre em courses', async () => {
  const {deps} = depsFalsosMetodos({
    lerEstado: () => ({activeCourseId: 'mesa-free'}),
    livrePayload: () => ({
      workspace: {kind: 'free', id: 'mesa-free'},
      courses: (/** @type {any[]} */ base) => [{kind: 'free', id: 'mesa-free', name: 'Livre', path: ''}, ...base],
      library: [], session: '', sessions: [], courseName: 'Livre',
    }),
  });
  const fabrica = criarMetodosConfig(deps);
  await fabrica.metodos.saveConfig({
    vaultPath: '/tmp/cofre',
    courses: [{id: 'calculo', name: 'Cálculo I', path: '/tmp/mat/calc'}],
  });
  const dados = await fabrica.construirDadosIniciais();
  assert.equal(dados.courseId, 'mesa-free');
  assert.deepEqual(dados.courses.map((curso) => curso.id), ['mesa-free', 'calculo']);
});

test('fabrica: executavel so muda pelo seletor (keepSaved fiel)', async () => {
  const {deps, disco} = depsFalsosMetodos();
  const fabrica = criarMetodosConfig(deps);
  const inicial = await fabrica.metodos.getConfig();
  // caminho digitado sem passar pelo seletor: volta ao salvo (vazio aqui)
  await fabrica.metodos.saveConfig({...inicial.config, vaultPath: '/v', opencodePath: '/digitado/opencode'});
  assert.equal(disco.config.opencodePath, '');
  // pelo seletor (invoke fake do diálogo): fica
  const invokeOriginal = deps.invoke;
  let campoEscolhido;
  deps.invoke = async (comando, args) => {
    if (comando !== 'casca_escolher') return invokeOriginal(comando, args);
    campoEscolhido = args?.campo;
    return {caminho: '/novo/opencode', nativo: false};
  };
  const escolhido = await fabrica.metodos.pickExecutable('opencode');
  assert.equal(escolhido, '/novo/opencode');
  assert.equal(campoEscolhido, 'opencode', 'o host recebe qual executável o seletor entregou');
  const relido = await fabrica.metodos.getConfig();
  await fabrica.metodos.saveConfig({...relido.config, opencodePath: escolhido});
  assert.equal(disco.config.opencodePath, '/novo/opencode');
  // e o valor salvo volta quando a view o manda de volta
  const deNovo = await fabrica.metodos.getConfig();
  await fabrica.metodos.saveConfig({...deNovo.config, opencodePath: '/outro/opencode'});
  assert.equal(disco.config.opencodePath, '/novo/opencode');
});

test('fabrica: saveConfig adota o objeto efetivo devolvido pelo Rust', async () => {
  const {deps, disco} = depsFalsosMetodos();
  disco.config = {
    vaultPath: '/tmp/cofre', runtimePath: '', piPath: '', claudePath: '',
    xournalPath: '', opencodePath: '/salvo/opencode', courses: [], hiddenCourses: [], desk: {},
  };
  const invokeBase = deps.invoke;
  deps.invoke = async (comando, args) => {
    if (comando === 'casca_escolher') return {caminho: '/novo/opencode', nativo: true};
    if (comando !== 'casca_config_gravar') return invokeBase(comando, args);
    /* Rust sem o caminho na memória da sessão: o keepSaved da fronteira
       manda o salvo de volta, e a memória do renderer não pode ficar no /novo. */
    const efetiva = {...JSON.parse(args.configJson), opencodePath: '/salvo/opencode'};
    disco.config = efetiva;
    return efetiva;
  };
  const fabrica = criarMetodosConfig(deps);
  const inicial = await fabrica.metodos.getConfig();
  const escolhido = await fabrica.metodos.pickExecutable('opencode');
  const salvo = await fabrica.metodos.saveConfig({...inicial.config, opencodePath: escolhido});
  assert.equal(salvo.config.opencodePath, '/salvo/opencode');
  assert.equal(fabrica.configGuardadaAtual().opencodePath, '/salvo/opencode');
});

test('fabrica: pickExecutable xournal envia o campo xournal ao host', async () => {
  const {deps} = depsFalsosMetodos();
  const invokeBase = deps.invoke;
  /** @type {any} */
  let pedido;
  deps.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_escolher') {
      pedido = args;
      return {caminho: '/novo/xournalpp', nativo: false};
    }
    return invokeBase(comando, args);
  };
  const fabrica = criarMetodosConfig(deps);
  const escolhido = await fabrica.metodos.pickExecutable('xournal');
  assert.equal(escolhido, '/novo/xournalpp');
  assert.equal(pedido?.tipo, 'executavel');
  assert.equal(pedido?.campo, 'xournal', 'o host recebe qual executável o seletor entregou');
});

test('fabrica: setCalculatorVisible adota o objeto efetivo devolvido pelo Rust', async () => {
  const {deps, disco} = depsFalsosMetodos();
  disco.config = {
    vaultPath: '/tmp/cofre', runtimePath: '', piPath: '', claudePath: '',
    xournalPath: '', opencodePath: '/salvo/opencode', courses: [], hiddenCourses: [], desk: {calculator: true},
  };
  const invokeBase = deps.invoke;
  deps.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando !== 'casca_config_gravar') return invokeBase(comando, args);
    const enviada = JSON.parse(args.configJson);
    const efetiva = {
      ...enviada,
      xournalPath: '/detectado/xournalpp',
      desk: {...enviada.desk, calculator: true},
    };
    disco.config = efetiva;
    return efetiva;
  };
  const fabrica = criarMetodosConfig(deps);
  await fabrica.metodos.setCalculatorVisible(false);
  assert.equal(fabrica.configGuardadaAtual()?.desk?.calculator, true, 'vale o objeto efetivo, não o pedido');
  assert.equal(fabrica.configGuardadaAtual()?.xournalPath, '/detectado/xournalpp');
});

test('chave da mesa grava só o desk, sem parar o tutor, e o erro sobe', async () => {
  const {deps, disco} = depsFalsosMetodos();
  disco.config = {vaultPath: '/cofre', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '/salvo/opencode', courses: [], hiddenCourses: [{id: 'velha', name: 'Velha', path: '/velha'}], desk: {calculator: true}};
  const paradas = /** @type {string[]} */ ([]);
  deps.invalidarConnect = (/** @type {string} */ motivo) => { paradas.push(motivo); };
  const fabrica = criarMetodosConfig(deps);
  const desk = await fabrica.metodos.saveDesk({calculator: false});
  assert.equal(desk.calculator, false);
  assert.equal(disco.config.desk.calculator, false);
  assert.deepEqual([disco.config.opencodePath, disco.config.hiddenCourses.length, disco.config.vaultPath], ['/salvo/opencode', 1, '/cofre']);
  assert.deepEqual(paradas, []);
  const invokeBase = deps.invoke;
  deps.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config_gravar') throw {message: 'disco cheio', code: 'ENOSPC'};
    return invokeBase(comando, args);
  };
  await assert.rejects(fabrica.metodos.saveDesk({calculator: true}), /disco cheio/);
  assert.equal(fabrica.configGuardadaAtual()?.desk?.calculator, false);
});

test('fabrica: adotarCursoImportado adota o objeto efetivo devolvido pelo Rust', async () => {
  const {deps, disco} = depsFalsosMetodos();
  disco.config = {
    vaultPath: '/tmp/cofre', runtimePath: '', piPath: '', claudePath: '',
    xournalPath: '', opencodePath: '/salvo/opencode', courses: [], hiddenCourses: [], desk: {},
  };
  const invokeBase = deps.invoke;
  deps.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando !== 'casca_config_gravar') return invokeBase(comando, args);
    const enviada = JSON.parse(args.configJson);
    const efetiva = {
      ...enviada,
      xournalPath: '/detectado/xournalpp',
      courses: enviada.courses.map((/** @type {any} */ curso) => curso.id === 'importada'
        ? {...curso, name: 'Importada efetiva'}
        : curso),
    };
    disco.config = efetiva;
    return efetiva;
  };
  const fabrica = criarMetodosConfig(deps);
  const adotada = await fabrica.adotarCursoImportado({id: 'importada', name: 'Importada', path: '/tmp/importada'});
  assert.equal(adotada?.xournalPath, '/detectado/xournalpp');
  assert.equal(fabrica.configGuardadaAtual()?.xournalPath, '/detectado/xournalpp');
  assert.equal(fabrica.configGuardadaAtual()?.courses?.[0]?.name, 'Importada efetiva');
  assert.deepEqual(fabrica.cursosAtuais().map((/** @type {any} */ curso) => curso.name), ['Importada efetiva']);
});

test('fabrica: config do disco preserva xournalPath salvo/autodetectado no payload inicial', async () => {
  const {deps, disco} = depsFalsosMetodos();
  disco.config = {
    vaultPath: '/tmp/cofre', runtimePath: '', piPath: '', claudePath: '',
    xournalPath: '/usr/bin/xournalpp', opencodePath: '', courses: [], hiddenCourses: [], desk: {},
  };
  const fabrica = criarMetodosConfig(deps);
  const dados = await fabrica.metodos.getConfig();
  assert.equal(dados.config.xournalPath, '/usr/bin/xournalpp', 'leitura do disco não pode zerar o executável salvo');
  await fabrica.metodos.saveConfig({...dados.config, vaultPath: '/tmp/cofre'});
  assert.equal(disco.config.xournalPath, '/usr/bin/xournalpp', 'salvar de novo mantém o caminho salvo');
});

test('fabrica: Linux virgem semeia xournalPath detectado sem quebrar needsSetup', async () => {
  /** @type {Record<string, any>} */
  const disco = {config: null};
  const {deps} = depsFalsosMetodos({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config_ler') {
        return {existe: false, config: null, vault_existe: false, xournal_path_linux: '/usr/bin/xournalpp'};
      }
      if (comando === 'casca_config_gravar') {
        disco.config = JSON.parse(args.configJson);
        return {ok: true};
      }
      return undefined;
    },
  });
  const fabrica = criarMetodosConfig(deps);
  const inicial = await fabrica.metodos.getConfig();
  assert.equal(inicial.needsSetup, true, 'instalação virgem continua needsSetup');
  assert.deepEqual(inicial.visibleCourses, []);
  assert.equal(inicial.config.xournalPath, '/usr/bin/xournalpp', 'semente fiel nasce com o detectado');
  const salvo = await fabrica.metodos.saveConfig({
    ...inicial.config,
    vaultPath: '/tmp/cofre-virgem',
    courses: [{id: 'calculo', name: 'Cálculo I', path: '/tmp/mat/calc'}],
  });
  assert.equal(salvo.needsSetup, false);
  assert.equal(disco.config.xournalPath, '/usr/bin/xournalpp', 'salvar preserva o detectado na semente');
});

test('fabrica: idioma get/set persiste e devolve o tutor guardado (follow) com chosen', async () => {
  const {deps, estadoDe} = depsFalsosMetodos();
  const fabrica = criarMetodosConfig(deps);
  assert.deepEqual(await fabrica.metodos.languageGet(), {ui: 'pt-BR', tutor: 'follow', chosen: false});
  assert.deepEqual(await fabrica.metodos.languageSet({ui: 'en'}), {ui: 'en', tutor: 'follow', chosen: true});
  assert.equal(estadoDe().uiLanguage, 'en');
  assert.deepEqual(await fabrica.metodos.languageGet(), {ui: 'en', tutor: 'follow', chosen: true});
  await assert.rejects(() => fabrica.metodos.languageSet({ui: 'fr'}), /"pt-BR" ou "en"/);
});

test('fabrica: firstRunPrepare rejeita pasta nao entregue pelo seletor', async () => {
  const {deps} = depsFalsosMetodos();
  const fabrica = criarMetodosConfig(deps);
  const sugestao = await fabrica.metodos.firstRunDefaults();
  assert.match(sugestao.dataFolder, /Documents\/Summa/);
  await fabrica.metodos.firstRunPrepare(sugestao.dataFolder);
  await assert.rejects(() => fabrica.metodos.firstRunPrepare('/etc/qualquer'), /pelo seletor/);
});

test('fabrica: firstRunPrepare aceita o cofre Obsidian sugerido sem abrir o seletor', async () => {
  const dataFolder = 'C:\\Users\\Administrator\\Documents\\Summa';
  const obsidianVault = 'C:\\Users\\Administrator\\Documents\\Obsidian Vault';
  const {deps, chamadasInvoke} = depsFalsosMetodos();
  const invoke = deps.invoke;
  deps.invoke = async (comando, args) => comando === 'casca_primeira_defaults'
    ? {dataFolder, obsidianVault}
    : invoke(comando, args);
  const fabrica = criarMetodosConfig(deps);
  const sugestao = await fabrica.metodos.firstRunDefaults();
  assert.deepEqual(sugestao, {dataFolder, obsidianVault});
  assert.equal(await fabrica.metodos.firstRunPrepare(sugestao.obsidianVault), obsidianVault);
  assert.deepEqual(chamadasInvoke, [['casca_primeira_preparar', {folder: obsidianVault}]]);
});

test('fabrica: firstRunPickDataFolder entrega ao host com campo primeira e preparar envia so folder', async () => {
  const {deps, chamadasInvoke} = depsFalsosMetodos();
  const invoke = deps.invoke;
  /** @type {any} */
  let pedidoEscolher;
  const escolhida = '/tmp/casca-teste/Dados Novos';
  deps.invoke = async (comando, args) => {
    if (comando === 'casca_escolher') {
      pedidoEscolher = args;
      return {caminho: escolhida, nativo: true};
    }
    return invoke(comando, args);
  };
  const fabrica = criarMetodosConfig(deps);
  assert.equal(await fabrica.metodos.firstRunPickDataFolder(), escolhida);
  assert.deepEqual(pedidoEscolher, {tipo: 'pasta', titulo: '', campo: 'primeira'});
  chamadasInvoke.length = 0;
  assert.equal(await fabrica.metodos.firstRunPrepare(escolhida), escolhida);
  assert.deepEqual(chamadasInvoke, [['casca_primeira_preparar', {folder: escolhida}]]);
});

test('fabrica: favoritos salvam na loja do curso e voltam no getConfig', async () => {
  const {deps} = depsFalsosMetodos();
  const fabrica = criarMetodosConfig(deps);
  const inicial = await fabrica.metodos.getConfig();
  await fabrica.metodos.saveConfig({
    ...inicial.config, vaultPath: '/v',
    courses: [{id: 'calc', name: 'Cálculo', path: '/tmp/calc'}],
  });
  const lista = await fabrica.metodos.bookmarksSave({
    mode: 'add', courseId: 'calc', item: {name: 'Limites', path: '/x.pdf', page: 2},
  });
  assert.equal(lista.length, 1);
  const relido = await fabrica.metodos.getConfig();
  assert.equal(relido.bookmarks.length, 1);
  assert.equal(relido.bookmarks[0].page, 2);
});

test('favoritos: o segundo da matéria grava e a remoção acha a lista existente', async () => {
  const {deps} = depsFalsosMetodos();
  const fabrica = criarMetodosConfig(deps);
  await fabrica.metodos.getConfig();
  const segundo = {name: 'Derivadas', path: '/x.pdf', page: 9};
  await fabrica.metodos.bookmarksSave({mode: 'add', courseId: 'calc', item: {name: 'Limites', path: '/x.pdf', page: 2}});
  const dois = await fabrica.metodos.bookmarksSave({mode: 'add', courseId: 'calc', item: segundo});
  assert.deepEqual(dois.map((/** @type {any} */ item) => item.page).sort(), [2, 9]);
  const um = await fabrica.metodos.bookmarksSave({mode: 'remove', courseId: 'calc', item: dois.find((/** @type {any} */ item) => item.page === 9)});
  assert.deepEqual(um.map((/** @type {any} */ item) => item.page), [2]);
});

test('pdf preferido: o token do painel vence; sem token, o primeiro livre', () => {
  const biblioteca = [
    {name: 'a.pdf', path: '/m/a.pdf', folder: ''},
    {name: 'formulario.pdf', path: '/m/formulario.pdf', folder: ''},
  ];
  const usados = new Set();
  assert.equal(escolherPdfPreferidoMetodos(biblioteca, {prefer: ['formulario']}, usados), '/m/formulario.pdf');
  assert.equal(escolherPdfPreferidoMetodos(biblioteca, {}, usados), '/m/a.pdf');
  assert.equal(escolherPdfPreferidoMetodos(biblioteca, {}, usados), null);
});

test('atalhos: normalizarInitTecla exige tecla e modificador de sistema', () => {
  assert.equal(normalizarInitTecla({key: 'k', metaKey: true})?.key, 'k');
  assert.equal(normalizarInitTecla({key: 'k'}), null);
  assert.equal(normalizarInitTecla({code: 'KeyK', ctrlKey: true})?.code, 'KeyK');
  assert.equal(normalizarInitTecla('nada'), null);
});

test('atalhos: decidirTecla remapeia o combo novo para o padrao e engole o padrao sozinho', () => {
  const padrao = {key: 'k', code: '', metaKey: true, ctrlKey: false, altKey: false, shiftKey: true};
  const entrada = {id: 'chat', current: {key: 'j', code: '', metaKey: true, ctrlKey: false, altKey: false, shiftKey: true}, defaults: [padrao], loose: false};
  const novo = decidirTecla(entrada.current, [entrada], false);
  assert.deepEqual(novo?.replay, padrao);
  const engolido = decidirTecla(padrao, [entrada], false);
  assert.deepEqual(engolido, {replay: null});
  const outro = decidirTecla({key: 'x', code: '', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false}, [entrada], false);
  assert.equal(outro, null);
  assert.equal(decidirTecla(entrada.current, [entrada], true), null);
});

test('os PDFs principais: o padrão acha o nome nos dois idiomas, e o que a pessoa digitou não muda', async () => {
  const {escolherPdfPreferidoMetodos: escolher} = await import('../casca-real/config-metodos.mjs');
  const {normalizarDeskConfig} = await import('../casca-real/config-shim.mjs');
  const pdf = (/** @type {string} */ name) => ({name, path: `/m/${name}`});
  const [enunciado, formulas] = normalizarDeskConfig(null).panels;
  for (const nomes of [['Aula.pdf', 'Limits.pdf', 'Formula sheet.pdf'], ['Aula.pdf', 'Limites.pdf', 'Formulário.pdf']]) {
    const usados = new Set();
    assert.deepEqual([enunciado, formulas].map((p) => escolher(nomes.map(pdf), p, usados)), nomes.slice(1).map((n) => `/m/${n}`));
  }
  assert.equal(escolher(['Aula.pdf', 'Limits.pdf', 'Prova.pdf'].map(pdf), {prefer: ['Prova']}, new Set()), '/m/Prova.pdf');
  assert.deepEqual(normalizarDeskConfig({panels: [{prefer: ['Prova']}, {prefer: ['Resumo']}]}).panels.map((/** @type {any} */ p) => p.prefer), [['Prova'], ['Resumo']]);
});
