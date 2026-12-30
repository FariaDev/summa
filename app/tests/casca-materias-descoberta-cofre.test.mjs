// @ts-check
/* Descoberta de matérias no cofre (`<vault>/Courses/<matéria>/_state.md`):
   a regra e os rótulos vêm de `desk/courses.cjs:25-52,147-173` da 1.5.3.
   O comando Rust `casca_cursos_descobrir` lê a config gravada, devolve as
   pastas elegíveis na ordem do `readdirSync` e o `error.code` quando `Courses`
   não é legível; o shim aplica rótulos (`DEFAULT_LABELS` + nomes da config) e
   a mescla de `cursosVisiveisConfig`. Aqui a fiação real de
   `criarMetodosConfig` roda sobre um cofre sintético em pasta temporária e um
   disco de config em memória: nada é gravado no cofre e nada sai sem Salvar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';
import {normalizarConfig, precisaDeSetupConfig} from '../casca-real/config-shim.mjs';

/** Cria um cofre sintético temporário com o conteúdo pedido.
 * @param {Record<string, string | null>} pastas mapa relativo -> conteúdo de `_state.md` (string) ou pasta sem estado (`null`)
 * @returns {{base: string, vault: string, limpar: () => void}}
 */
function cofreSintetico(pastas) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-descoberta-'));
  const vault = path.join(base, 'vault');
  fs.mkdirSync(path.join(vault, 'Courses'), {recursive: true});
  for (const [rel, estado] of Object.entries(pastas)) {
    const pasta = path.join(vault, 'Courses', rel);
    if (estado === null) {
      fs.mkdirSync(pasta, {recursive: true});
    } else {
      fs.mkdirSync(pasta, {recursive: true});
      fs.writeFileSync(path.join(pasta, '_state.md'), estado);
    }
  }
  return {base, vault, limpar: () => fs.rmSync(base, {recursive: true, force: true})};
}

/** O contrato do comando Rust `casca_cursos_descobrir` (só leitura) sobre o
 * cofre sintético: nomes de pastas-diretório (symlink seguido) com `_state.md`
 * na ordem do `readdirSync`, e o `code` quando `Courses` existe e não dá para
 * listar. O comando Rust de verdade tem provas próprias em `config.rs`.
 * @param {string | null | undefined} vault
 * @returns {{cursos: string[], erro: string}}
 */
function descobrirComandoSintetico(vault) {
  if (!vault || typeof vault !== 'string' || !vault.trim()) return {cursos: [], erro: ''};
  const root = path.join(vault.trim(), 'Courses');
  if (!fs.existsSync(root)) return {cursos: [], erro: ''};
  let entradas;
  try {
    entradas = fs.readdirSync(root);
  } catch (erro) {
    return {cursos: [], erro: String(/** @type {any} */ (erro)?.code || 'erro')};
  }
  const cursos = entradas.filter((nome) => {
    const pasta = path.join(root, nome);
    try {
      if (!fs.statSync(pasta).isDirectory()) return false;
    } catch {
      return false;
    }
    return fs.existsSync(path.join(pasta, '_state.md'));
  });
  return {cursos, erro: ''};
}

/** Fiação real de `criarMetodosConfig` com config em memória e cofre em tmp. */
function montarFabrica({configInicial = null, plataforma = process.platform} = {}) {
  const baseCasca = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-descoberta-casca-'));
  let configDisco = configInicial ? JSON.parse(JSON.stringify(configInicial)) : null;
  const bookmarks = {};
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  const invocacoes = /** @type {Array<{comando: string, args: any}>} */ ([]);
  let estado = {};
  const deps = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      invocacoes.push({comando, args});
      if (comando === 'casca_config_ler') {
        const caminhos = (Array.isArray(configDisco?.courses) ? configDisco.courses : [])
          .map((/** @type {any} */ c) => (typeof c?.path === 'string' ? c.path.trim() : ''))
          .filter((/** @type {string} */ p) => p && fs.existsSync(p));
        let vaultExiste = false;
        try {
          vaultExiste = typeof configDisco?.vaultPath === 'string' && configDisco.vaultPath.trim() !== ''
            && fs.statSync(configDisco.vaultPath.trim()).isDirectory();
        } catch { /* cofre ausente */ }
        return {
          existe: configDisco != null,
          config: configDisco == null ? null : JSON.parse(JSON.stringify(configDisco)),
          vault_existe: vaultExiste,
          caminhos_cursos_existentes: caminhos,
        };
      }
      if (comando === 'casca_cursos_descobrir') {
        assert.deepEqual(args ?? {}, {}, 'o comando não recebe caminho da webview');
        return descobrirComandoSintetico(configDisco?.vaultPath);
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
    dirCasca: () => baseCasca,
    lerConfigCasca: async () => ({virgem: false, dir: baseCasca}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    idiomaAtual: () => 'pt-BR',
    definirIdioma: () => {},
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async () => ({needsSetup: false, courseId: 'curso-b1', courses: [{id: 'curso-b1'}], state: estado, config: {}}),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
    plataforma: () => plataforma,
  };
  const fabrica = criarMetodosConfig(/** @type {any} */ (deps));
  return {
    fabrica,
    logs,
    invocacoes,
    disco: () => configDisco,
    gravarConfigDisco: (/** @type {any} */ novo) => { configDisco = JSON.parse(JSON.stringify(novo)); },
    definirEstado: (/** @type {Record<string, any>} */ novo) => { estado = novo; },
    limpar: () => fs.rmSync(baseCasca, {recursive: true, force: true}),
  };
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

/** Retrato byte a byte do cofre sintético para provar que descobrir/salvar não escreve nele. */
function retratoCofre(/** @type {string} */ raiz) {
  /** @type {Record<string, string>} */
  const mapa = {};
  const andar = (/** @type {string} */ dir) => {
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const cheio = path.join(dir, entrada.name);
      const rel = path.relative(raiz, cheio);
      if (entrada.isDirectory()) andar(cheio);
      else mapa[rel] = fs.readFileSync(cheio, 'utf8');
    }
  };
  andar(raiz);
  return mapa;
}

test('boot descobre matérias do cofre (rótulo padrão e da config) sem gravar nada', async () => {
  const cofre = cofreSintetico({
    'Calculus I': '---\ncourse: Calculus I\n---\n',
    'Physics I': '---\ncourse: Physics I\n---\n',
    'Sem Estado': null,
  });
  fs.writeFileSync(path.join(cofre.vault, 'Courses', 'arquivo.txt'), 'não é pasta');
  const config = normalizarConfig({
    vaultPath: cofre.vault,
    runtimePath: '/tmp/runtime-sintetico',
    courses: [{id: 'Physics I', name: 'Física Custom', path: path.join(cofre.vault, 'Courses', 'Physics I')}],
    hiddenCourses: [],
  });
  const antesCofre = retratoCofre(cofre.vault);
  const disco = montarFabrica({configInicial: config});
  try {
    const dados = await disco.fabrica.metodos.getConfig();
    const porId = Object.fromEntries(dados.visibleCourses.map((/** @type {any} */ c) => [c.id, c]));
    assert.deepEqual(Object.keys(porId).sort(), ['Calculus I', 'Physics I'], 'só pastas com _state.md; arquivo e pasta sem estado ficam fora');
    assert.equal(porId['Calculus I'].name, 'Cálculo I', 'DEFAULT_LABELS da 1.5.3');
    assert.equal(porId['Calculus I'].path, path.join(cofre.vault, 'Courses', 'Calculus I'), 'caminho da pasta como path.join fiel');
    assert.equal(porId['Physics I'].name, 'Física Custom', 'nome da config vence o rótulo padrão (config explícito vence)');
    assert.equal(dados.visibleCourses.length, 2, 'matéria da config e descoberta ao mesmo tempo não duplica');
    assert.equal(dados.courses.filter((/** @type {any} */ c) => c.id === 'Physics I').length, 1, 'lista de matérias com uma linha por matéria');
    assert.ok(dados.visibleCourses.some((/** @type {any} */ c) => c.id === dados.courseId), 'matéria descoberta pode ser a ativa do boot');
    assert.equal(dados.course, porId[dados.courseId].name);
    assert.equal(dados.needsSetup, false);
    assert.deepEqual(dados.config.courses, config.courses, 'config.courses não ganha cópia da descoberta');
    assert.deepEqual(disco.disco(), config, 'descobrir não grava config.json');
    assert.deepEqual(retratoCofre(cofre.vault), antesCofre, 'nada é escrito no cofre');
    assert.deepEqual(disco.logs, [], 'descoberta sadia não gera log');
    assert.ok(disco.invocacoes.some((chamada) => chamada.comando === 'casca_cursos_descobrir'),
      'a fiação chama o comando Rust de descoberta');
  } finally {
    disco.limpar();
    cofre.limpar();
  }
});

test('boot com Courses como arquivo: linha fiel areas/texto e código do erro, sem derrubar', async () => {
  const cofre = cofreSintetico({});
  fs.rmdirSync(path.join(cofre.vault, 'Courses'));
  fs.writeFileSync(path.join(cofre.vault, 'Courses'), 'arquivo no lugar da pasta');
  const config = normalizarConfig({vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: []});
  const disco = montarFabrica({configInicial: config});
  try {
    const dados = await disco.fabrica.metodos.getConfig();
    assert.deepEqual(dados.visibleCourses, [], 'sem descoberta, o config explícito (vazio) segue valendo');
    assert.deepEqual(disco.logs, [{
      area: 'courses', level: 'info',
      msg: 'pasta Courses do cofre ilegível (ENOTDIR): nenhuma matéria descoberta',
    }], 'mesma área e mesma frase de desk/courses.cjs:50-51');
    assert.equal(fs.readFileSync(path.join(cofre.vault, 'Courses'), 'utf8'), 'arquivo no lugar da pasta');
  } finally {
    disco.limpar();
    cofre.limpar();
  }
});

test('ocultas por id e por caminho escondem a descoberta; needsSetup usa a lista mesclada', async () => {
  const cofre = cofreSintetico({
    'Calculus I': '---\ncourse: Calculus I\n---\n',
    'Physics I': '---\ncourse: Physics I\n---\n',
  });
  const disco = montarFabrica({
    configInicial: normalizarConfig({
      vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: [],
      hiddenCourses: [
        {id: 'Calculus I', path: ''},
        {id: 'outro', path: path.join(cofre.vault, 'Courses', 'Physics I')},
      ],
    }),
  });
  try {
    const dados = await disco.fabrica.metodos.getConfig();
    assert.deepEqual(dados.visibleCourses, [], 'oculta casa por id OU por caminho, como mergeCourses');
    assert.equal(precisaDeSetupConfig({vaultPath: '', courses: []}, false, [{id: 'x', name: 'X', path: '/x'}]), false,
      'needsSetup fiel recebe live.courses: matéria descoberta não pede setup');
    assert.equal(precisaDeSetupConfig({vaultPath: '', courses: []}, false, []), true);
  } finally {
    disco.limpar();
    cofre.limpar();
  }
});

test('Salvar: tirar a descoberta do formulário entra nas ocultas, devolver tira, cofre intocado', async () => {
  const cofre = cofreSintetico({
    'Calculus I': '---\ncourse: Calculus I\n---\n',
    'Physics I': '---\ncourse: Physics I\n---\n',
  });
  const antesCofre = retratoCofre(cofre.vault);
  const disco = montarFabrica({
    configInicial: normalizarConfig({vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: [], hiddenCourses: []}),
  });
  try {
    const inicial = await disco.fabrica.metodos.getConfig();
    assert.deepEqual(inicial.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'Physics I']);

    /* O aluno tira Calculus I do formulário e salva. */
    const semCalculus = formularioConfig(inicial, inicial.visibleCourses.filter((/** @type {any} */ c) => c.id !== 'Calculus I'));
    const salvo = await disco.fabrica.metodos.saveConfig(semCalculus);
    const caminhoCalculus = path.join(cofre.vault, 'Courses', 'Calculus I');
    assert.deepEqual(salvo.config.hiddenCourses, [{id: 'Calculus I', path: caminhoCalculus}],
      'withHiddenCourses recebe live.courses já mesclada (boot-ipc-host.mts:129)');
    assert.deepEqual(disco.disco()?.hiddenCourses, [{id: 'Calculus I', path: caminhoCalculus}], 'a oculta foi gravada no config.json');
    assert.deepEqual(salvo.visibleCourses.map((/** @type {any} */ c) => c.id), ['Physics I']);
    assert.deepEqual(disco.logs, [
      {area: 'config', level: 'info', msg: 'matérias ocultas: Calculus I'},
      {area: 'config', level: 'info', msg: 'configurações salvas'},
    ]);
    assert.deepEqual(retratoCofre(cofre.vault), antesCofre, 'tirar do formulário não apaga nada do cofre');

    /* O aluno devolve a matéria ao formulário (mesma pasta) e salva. */
    disco.logs.length = 0;
    const devolvido = formularioConfig(salvo, [
      ...salvo.visibleCourses,
      {id: 'Calculus I', name: 'Cálculo I', path: caminhoCalculus},
    ]);
    const salvo2 = await disco.fabrica.metodos.saveConfig(devolvido);
    assert.deepEqual(salvo2.config.hiddenCourses, [], 'devolver a mesma pasta tira a matéria das ocultas');
    assert.deepEqual(salvo2.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'Physics I']);
    assert.deepEqual(disco.logs, [
      {area: 'config', level: 'info', msg: 'matérias ocultas: nenhuma'},
      {area: 'config', level: 'info', msg: 'configurações salvas'},
    ]);
    assert.deepEqual(retratoCofre(cofre.vault), antesCofre, 'devolver também não escreve no cofre');
  } finally {
    disco.limpar();
    cofre.limpar();
  }
});

test('restauração: recarregar o config refaz a descoberta e a lista viva', async () => {
  const cofre = cofreSintetico({
    'Calculus I': '---\ncourse: Calculus I\n---\n',
    'Physics I': '---\ncourse: Physics I\n---\n',
  });
  const disco = montarFabrica({
    configInicial: normalizarConfig({vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: [], hiddenCourses: []}),
  });
  try {
    const antes = await disco.fabrica.metodos.getConfig();
    assert.deepEqual(antes.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'Physics I']);
    /* O backup restaurado troca o config no disco; `carregarConfig(true)` é o
       caminho do `afterRestore` (`main.cjs:275-278`). */
    const restaurado = normalizarConfig({
      vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: [],
      hiddenCourses: [{id: 'Physics I', path: ''}],
    });
    disco.gravarConfigDisco(restaurado);
    await disco.fabrica.carregarConfig(true);
    const depois = await disco.fabrica.construirDadosIniciais();
    assert.deepEqual(depois.visibleCourses.map((/** @type {any} */ c) => c.id), ['Calculus I'],
      'após restaurar, mergeCourses(config) esconde a nova oculta e mantém a descoberta');
  } finally {
    disco.limpar();
    cofre.limpar();
  }
});

test('adoção de pacote: grava a matéria no config e remescla com a descoberta', async () => {
  const cofre = cofreSintetico({'Calculus I': '---\ncourse: Calculus I\n---\n'});
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-descoberta-adocao-'));
  const pastaImportada = path.join(base, 'Importada');
  fs.mkdirSync(pastaImportada, {recursive: true});
  const disco = montarFabrica({
    configInicial: normalizarConfig({vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: [], hiddenCourses: []}),
  });
  try {
    await disco.fabrica.metodos.getConfig();
    await disco.fabrica.adotarCursoImportado({id: 'importada', name: 'Importada', path: pastaImportada});
    const dados = await disco.fabrica.construirDadosIniciais();
    assert.deepEqual(dados.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'importada'],
      'main.cjs:282-284: config=next; courses=mergeCourses(config) mantém a descoberta e soma a importada');
    assert.deepEqual(disco.disco()?.courses, [{id: 'importada', name: 'Importada', path: pastaImportada}],
      'a matéria importada entra no config.json gravado');
  } finally {
    disco.limpar();
    cofre.limpar();
    fs.rmSync(base, {recursive: true, force: true});
  }
});

test('promoção da Livre: a lista remesclada mantém a descoberta e soma a matéria promovida', async () => {
  const cofre = cofreSintetico({'Calculus I': '---\ncourse: Calculus I\n---\n'});
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-descoberta-promo-'));
  const pastaPromovida = path.join(base, 'Física Nova');
  fs.mkdirSync(pastaPromovida, {recursive: true});
  const configInicial = normalizarConfig({vaultPath: cofre.vault, runtimePath: '/tmp/r', courses: [], hiddenCourses: []});
  const disco = montarFabrica({configInicial});
  try {
    const inicial = await disco.fabrica.metodos.getConfig();
    assert.deepEqual(inicial.visibleCourses.map((/** @type {any} */ c) => c.id), ['Calculus I']);
    const configPromovida = normalizarConfig({
      ...configInicial,
      courses: [{id: 'nova-materia', name: 'Física Nova', path: pastaPromovida}],
    });
    disco.gravarConfigDisco(configPromovida);
    await disco.fabrica.adotarConfigPromovida(configPromovida);
    const depois = await disco.fabrica.construirDadosIniciais();
    assert.deepEqual(depois.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'nova-materia'],
      'mergeCourses(live.config) pós-promoção inclui config nova + cofre descoberto');
    assert.deepEqual(disco.logs, [], 'free-promotion-host.cjs:161 chama mergeCourses sem appendLog');
  } finally {
    disco.limpar();
    cofre.limpar();
    fs.rmSync(base, {recursive: true, force: true});
  }
});
