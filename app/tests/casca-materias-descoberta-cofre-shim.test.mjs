// @ts-check
/* Descoberta de matérias no cofre pela FIAÇÃO REAL do shim (`shim-boot.mjs`
   importado com invoke fake sobre cofre sintético em pasta temporária):
   - boot em modo config mostra a matéria de `<vault>/Courses/<matéria>/_state.md`
     em `courses`/`visibleCourses`, ativa a primeira e não grava no cofre;
   - Salvar tira a descoberta do formulário -> entra em `hiddenCourses`; devolver
     a mesma pasta tira das ocultas; nada é escrito no cofre;
   - `backupActiveCourse` (backupShare/cursosBackup) enxerga a matéria descoberta;
   - promoção da Livre (`freePromote`) remescla `live.config` e mantém a
     descoberta junto da matéria promovida.
   Só dados sintéticos; nunca o cofre real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

/** O contrato do comando Rust `casca_cursos_descobrir` sobre o cofre sintético. */
function descobrirComandoSintetico(/** @type {string | null | undefined} */ vault) {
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

function cofreSintetico(/** @type {string[]} */ nomes) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-shim-descoberta-'));
  const vault = path.join(base, 'vault');
  fs.mkdirSync(path.join(vault, 'Courses'), {recursive: true});
  for (const nome of nomes) {
    const pasta = path.join(vault, 'Courses', nome);
    fs.mkdirSync(pasta, {recursive: true});
    fs.writeFileSync(path.join(pasta, '_state.md'), `---\ncourse: ${nome}\n---\n`);
  }
  return {base, vault};
}

function retratoCofre(/** @type {string} */ raiz) {
  /** @type {Record<string, string>} */
  const mapa = {};
  const andar = (/** @type {string} */ dir) => {
    for (const entrada of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const cheio = path.join(dir, entrada.name);
      if (entrada.isDirectory()) andar(cheio);
      else mapa[path.relative(raiz, cheio)] = fs.readFileSync(cheio, 'utf8');
    }
  };
  if (fs.existsSync(raiz)) andar(raiz);
  return mapa;
}

function estadoLivreSintetico() {
  return {
    courseId: 'mesa-free',
    activeCourseId: 'mesa-free',
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          nativePath: 'free-session:s1', engine: 'opencode', draft: '',
          pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''},
          referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
        },
      },
      workspaces: {
        s1: {
          version: 2, id: 's1', title: 'Sessão livre', draft: '',
          nativePath: 'free-session:s1', materials: [], promotion: null, rev: 0,
          createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    },
    quadro: {},
  };
}

/**
 * Sobe o shim real (uma instância por `sufixo`) com config/desk em memória,
 * cofre sintético em tmp e invoke fake que responde descoberta de verdade.
 * @param {{sufixo: string, vault: string, estadoInicial: Record<string, any>, configInicial: Record<string, any>, pastaPaiPromocao?: string}} opcoes
 */
async function subirCasca({sufixo, vault, estadoInicial, configInicial, pastaPaiPromocao = ''}) {
  const dirCasca = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-shim-casca-'));
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = JSON.parse(JSON.stringify(configInicial));
  /** @type {Array<{area: string, level: string, mensagem: string}>} */
  const logsDesk = [];
  /** @type {string[]} */
  const pastasAbertas = [];
  const estudo = new Map();
  let falharConfigGravar = false;
  let idCursoImportado = 'importada';
  let gravacoesEstado = 0;
  let gravacoesEstudo = 0;
  const arquivoPacote = path.join(os.tmpdir(), `pacote-sintetico-${sufixo}.mesa-materia`);
  const platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux';
  let proximoId = 0;
  const promo = {plano: /** @type {any} */ (null)};
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = /** @type {any} */ ({search: '?lang=pt-BR', href: 'http://tauri.localhost/?lang=pt-BR'});
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {
          dir: dirCasca, platform, estadoJson, medir: false, pdf: null, livre: false, virgem: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', tutorVersaoAntiga: '', capturarDisponivel: false,
        };
      }
      if (comando === 'casca_config_ler') {
        const caminhos = (Array.isArray(configAtual?.courses) ? configAtual.courses : [])
          .map((/** @type {any} */ c) => (typeof c?.path === 'string' ? c.path : ''))
          .filter((/** @type {string} */ p) => p && fs.existsSync(p));
        return {
          existe: true,
          config: JSON.parse(JSON.stringify(configAtual)),
          vault_existe: Boolean(typeof configAtual?.vaultPath === 'string' && configAtual.vaultPath
            && fs.existsSync(configAtual.vaultPath)),
          caminhos_cursos_existentes: caminhos,
        };
      }
      if (comando === 'casca_cursos_descobrir') {
        assert.deepEqual(args ?? {}, {}, 'o comando não recebe caminho da webview');
        return descobrirComandoSintetico(configAtual?.vaultPath);
      }
      if (comando === 'casca_config_gravar') {
        if (falharConfigGravar) throw new Error('falha sintética ao gravar a configuração');
        configAtual = JSON.parse(args.configJson);
        return {ok: true};
      }
      if (comando === 'casca_gravar_estado') {
        gravacoesEstado += 1;
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_desk_log') {
        logsDesk.push({area: String(args.area || ''), level: String(args.level || ''), mensagem: String(args.mensagem || '')});
        return null;
      }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_escolher') {
        if (args?.tipo === 'pasta' && args?.campo === 'promocao' && pastaPaiPromocao) return {caminho: pastaPaiPromocao};
        if ((args?.tipo === 'pasta' || args?.tipo === 'pasta-criar') && pastaPaiPromocao) return {caminho: pastaPaiPromocao};
        if (args?.tipo === 'mesa-materia') return {caminho: arquivoPacote};
        return null;
      }
      if (comando === 'casca_stat_simples') {
        return {tamanho: 10, mtimeMs: 0, ehArquivo: String(args.caminho || '') === arquivoPacote};
      }
      if (comando === 'casca_pacote_preparar') {
        return {
          destination: {dir: path.join(String(args.pastaDestino || ''), 'Importada'), name: 'Importada', renamed: false},
          counts: {files: 1, bytes: 10, materials: 1, learning: 0, conversations: 0, stores: 0},
          conversations: [],
        };
      }
      if (comando === 'casca_pacote_importar') {
        const destination = path.join(String(args.pastaDestino || ''), 'Importada');
        const materialsDir = path.join(destination, 'materiais');
        fs.mkdirSync(materialsDir, {recursive: true});
        return {
          imported: true, destination, courseId: idCursoImportado, materialsDir,
          learningDir: path.join(destination, 'estudo'), storeDir: path.join(destination, 'mesa'),
          conversationsDir: path.join(destination, 'conversas'), files: 1, record: {},
          annotationsItems: [{
            id: 'n-importada', kind: 'note', quote: 'q', note: 'n',
            ref: {name: 'a.pdf', rel: 'a.pdf', path: path.join(materialsDir, 'a.pdf'), page: 1},
          }],
        };
      }
      if (comando === 'casca_livre_promover_preparar') {
        assert.deepEqual(Object.keys(args).sort(), ['materiais', 'nomePastaBase', 'parentDir', 'sessaoId']);
        proximoId += 1;
        const token = '0123456789abcdef01234567';
        const nomePasta = `${args.nomePastaBase}`;
        promo.plano = {
          status: 'prepared', token, at: '',
          folderName: nomePasta, folderPath: path.join(String(args.parentDir), nomePasta),
          parentDir: String(args.parentDir), stagingPath: path.join(String(args.parentDir), `.staging-${token}`),
          materials: (args.materiais || []).map((/** @type {any} */ m) => ({name: m.name, bytes: m.bytes, sha256: m.sha256})),
          courseId: '', courseName: '',
        };
        return promo.plano;
      }
      if (comando === 'casca_livre_promover_plano') {
        assert.deepEqual(Object.keys(args), ['token']);
        return promo.plano;
      }
      if (comando === 'casca_livre_promover_alvo') {
        const palco = args.caminho === promo.plano?.stagingPath;
        return {existe: palco, pasta: palco};
      }
      if (comando === 'casca_livre_promover_conferir') {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      }
      if (comando === 'casca_livre_promover_commit') {
        assert.deepEqual(Object.keys(args), ['token']);
        const plano = promo.plano;
        if (plano?.folderPath) fs.mkdirSync(plano.folderPath, {recursive: true});
        if (plano) plano.status = 'promoted';
        return null;
      }
      if (comando === 'casca_livre_promover_desfazer') {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      }
      if (comando === 'casca_livre_promover_esquecer') {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      }
      if (comando === 'casca_livre_diario_abrir') {
        assert.deepEqual(Object.keys(args).sort(), ['arquivos', 'registro', 'token'],
          'abrir diário recebe token, arquivos por rótulo e registro (sem dirCasca/caminho)');
        assert.deepEqual(args.arquivos, [{rotulo: 'desk'}, {rotulo: 'config'}]);
        return null;
      }
      if (comando === 'casca_livre_diario_marcar') {
        assert.deepEqual(Object.keys(args).sort(), ['fase', 'token'], 'marcar recebe token e fase');
        return null;
      }
      if (comando === 'casca_livre_diario_restaurar') {
        assert.deepEqual(Object.keys(args), ['token'], 'restaurar recebe só token');
        return null;
      }
      if (comando === 'casca_livre_diario_concluir') {
        assert.deepEqual(Object.keys(args), ['token'], 'concluir recebe só token');
        return null;
      }
      if (comando === 'casca_livre_diarios_listar') {
        assert.deepEqual(Object.keys(args), [], 'listar diários não recebe argumentos');
        return [];
      }
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') {
        gravacoesEstudo += 1;
        estudo.set(args.nome, args.texto);
        return null;
      }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_listar_pdfs') {
        const dir = String(args.dir || '');
        if (configAtual?.vaultPath && dir === path.join(String(configAtual.vaultPath), 'Courses', 'Physics I')) {
          return [{name: 'aula-sintetica.pdf', path: path.join(dir, 'aula-sintetica.pdf'), folder: ''}];
        }
        return [];
      }
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_curso_pasta_abrir') {
        pastasAbertas.push(String(args.pasta || ''));
        return null;
      }
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar' || comando === 'casca_ggb_cache_apagar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_xopp_canonico') return null;
      if (typeof comando === 'string' && comando.startsWith('casca_atividade_loja_')) return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?materias-descoberta-cofre-${sufixo}`);
  const desk = /** @type {any} */ (globalThis.window).desk;
  return {
    desk,
    dirCasca,
    logsDesk,
    pastasAbertas,
    estudo,
    estadoAtual: () => JSON.parse(estadoJson),
    configAtual: () => JSON.parse(JSON.stringify(configAtual)),
    falharConfigAoGravar: (/** @type {boolean} */ valor) => { falharConfigGravar = valor; },
    definirIdImportado: (/** @type {string} */ id) => { idCursoImportado = id; },
    zerarContadores: () => { gravacoesEstado = 0; gravacoesEstudo = 0; },
    gravacoesEstado: () => gravacoesEstado,
    gravacoesEstudo: () => gravacoesEstudo,
    limpar: () => {
      fs.rmSync(dirCasca, {recursive: true, force: true});
    },
  };
}

function formularioDe(/** @type {any} */ dados, /** @type {any[]} */ cursos) {
  const cfg = dados.config;
  return {
    vaultPath: cfg.vaultPath, runtimePath: cfg.runtimePath,
    piPath: cfg.piPath, claudePath: cfg.claudePath, xournalPath: cfg.xournalPath, opencodePath: cfg.opencodePath,
    courses: cursos.map((/** @type {any} */ c) => ({id: c.id, name: c.name, path: c.path})),
    desk: cfg.desk,
  };
}

test('shim real: boot descobre, ativa a matéria do cofre, backup enxerga e Salvar tira/devolve sem tocar no cofre', async () => {
  const cofre = cofreSintetico(['Calculus I', 'Physics I']);
  const antes = retratoCofre(cofre.vault);
  const casca = await subirCasca({
    sufixo: 'boot-save',
    vault: cofre.vault,
    estadoInicial: {courseId: '', activeCourseId: '', session: '', courseStates: {}, pdfs: []},
    configInicial: {vaultPath: cofre.vault, runtimePath: '', courses: [], hiddenCourses: [], desk: {}},
  });
  try {
    const inicial = await casca.desk.init();
    assert.deepEqual(inicial.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'Physics I']);
    assert.equal(inicial.courseId, inicial.visibleCourses[0].id, 'a matéria descoberta é a ativa do boot');
    assert.equal(inicial.course, inicial.visibleCourses[0].name);
    assert.deepEqual(inicial.courses.map((/** @type {any} */ c) => c.id).filter((/** @type {string} */ id) => id !== 'mesa-free').sort(),
      ['Calculus I', 'Physics I']);

    /* Backup (`cursosBackup()` → services.courses() do main fiel) enxerga a descoberta. */
    const ativaBackup = await casca.desk.backupActiveCourse();
    assert.equal(ativaBackup.id, inicial.courseId, 'backupActiveCourse usa o live.courses mesclado (id)');
    assert.equal(ativaBackup.name, inicial.course, 'backupActiveCourse usa o live.courses mesclado (nome)');
    assert.equal(ativaBackup.path, path.join(cofre.vault, 'Courses', inicial.courseId),
      'backupActiveCourse usa o live.courses mesclado (pasta da matéria descoberta)');

    /* Busca: o catálogo percorre o `live.courses` mesclado (`main.cjs:269`). */
    const catalogo = await casca.desk.studySearchCatalog();
    const idsCatalogo = catalogo.courses.map((/** @type {any} */ c) => c.id);
    for (const id of ['Calculus I', 'Physics I']) assert.ok(idsCatalogo.includes(id), `${id} na busca; veio ${idsCatalogo}`);

    /* Troca de matéria: a matéria descoberta é destino válido e ativa. */
    const trocado = await casca.desk.switchCourse('Physics I');
    assert.equal(trocado.courseId, 'Physics I');
    assert.equal(trocado.course, 'Física I');

    /* PDF/biblioteca da matéria descoberta: a varredura usa a pasta que veio
       da descoberta e devolve a biblioteca (sem guarda de config no caminho). */
    const biblioteca = await casca.desk.courseLibrary();
    assert.equal(biblioteca.courseId, 'Physics I');
    assert.deepEqual(biblioteca.library.map((/** @type {any} */ item) => item.path),
      [path.join(cofre.vault, 'Courses', 'Physics I', 'aula-sintetica.pdf')],
      'courseLibrary varre a pasta da matéria descoberta');
    await casca.desk.revealCourseFolder();
    assert.deepEqual(casca.pastasAbertas, [path.join(cofre.vault, 'Courses', 'Physics I')],
      'revealCourseFolder abre a pasta da matéria descoberta (pastaMateriaAtiva)');

    /* Salvar tirando Calculus I do formulário: entra nas ocultas. */
    const semCalculus = formularioDe(inicial, inicial.visibleCourses.filter((/** @type {any} */ c) => c.id !== 'Calculus I'));
    const salvo = await casca.desk.saveConfig(semCalculus);
    const caminhoCalculus = path.join(cofre.vault, 'Courses', 'Calculus I');
    assert.deepEqual(salvo.config.hiddenCourses, [{id: 'Calculus I', path: caminhoCalculus}]);
    assert.deepEqual(salvo.visibleCourses.map((/** @type {any} */ c) => c.id), ['Physics I']);

    /* Devolver a mesma pasta: sai das ocultas e volta para a lista. */
    const comCalculus = formularioDe(salvo, [
      ...salvo.visibleCourses,
      {id: 'Calculus I', name: 'Cálculo I', path: caminhoCalculus},
    ]);
    const devolvido = await casca.desk.saveConfig(comCalculus);
    assert.deepEqual(devolvido.config.hiddenCourses, []);
    assert.deepEqual(devolvido.visibleCourses.map((/** @type {any} */ c) => c.id).sort(), ['Calculus I', 'Physics I']);
    assert.deepEqual(retratoCofre(cofre.vault), antes, 'boot, backup e Salvar (tirar/devolver) não escrevem no cofre');
  } finally {
    casca.limpar();
    fs.rmSync(cofre.base, {recursive: true, force: true});
  }
});

test('shim real: promoção da Livre preserva a matéria descoberta na lista remesclada', async () => {
  const cofre = cofreSintetico(['Calculus I']);
  const casca = await subirCasca({
    sufixo: 'promocao',
    vault: cofre.vault,
    estadoInicial: estadoLivreSintetico(),
    configInicial: {vaultPath: cofre.vault, runtimePath: '', courses: [], hiddenCourses: [], desk: {}},
    pastaPaiPromocao: cofre.base,
  });
  const antes = retratoCofre(cofre.vault);
  try {
    await casca.desk.init();
    const resultado = await casca.desk.freePromote({name: 'Física Nova'});
    assert.equal(resultado.created, true);
    const idNovo = resultado.course.id;
    assert.equal(resultado.data.courseId, idNovo, 'a matéria promovida vira a ativa');
    const idsVisiveis = resultado.data.visibleCourses.map((/** @type {any} */ c) => c.id);
    assert.ok(idsVisiveis.includes('Calculus I'),
      `promoção (free-promotion-host.cjs:161) remescla mergeCourses(live.config) e mantém a descoberta; veio ${JSON.stringify(idsVisiveis)}`);
    assert.ok(idsVisiveis.includes(idNovo), 'a matéria promovida entra na lista mesclada');
    assert.deepEqual(retratoCofre(cofre.vault), antes, 'a promoção só cria a pasta escolhida fora do cofre; o cofre fica intocado');
  } finally {
    casca.limpar();
    fs.rmSync(cofre.base, {recursive: true, force: true});
  }
});

test('shim real: falha ao gravar config na adoção sobe o erro antes de estado, notas ou desk', async () => {
  const cofre = cofreSintetico(['Calculus I']);
  const casca = await subirCasca({
    sufixo: 'adocao-falha',
    vault: cofre.vault,
    estadoInicial: {courseId: '', activeCourseId: '', session: '', courseStates: {}, pdfs: []},
    configInicial: {vaultPath: cofre.vault, runtimePath: '', courses: [], hiddenCourses: [], desk: {}},
    pastaPaiPromocao: cofre.base,
  });
  try {
    await casca.desk.init();
    const antesConfig = casca.configAtual();
    const antesEstado = casca.estadoAtual();
    const antesVisiveis = (await casca.desk.getConfig()).visibleCourses.map((/** @type {any} */ c) => c.id).sort();
    const pasta = await casca.desk.backupPickFolder();
    const arquivo = await casca.desk.sharePickFile();
    casca.zerarContadores();
    casca.falharConfigAoGravar(true);
    await assert.rejects(
      () => casca.desk.shareImportCourse({file: arquivo, directory: pasta}),
      /falha sintética ao gravar a configuração/,
      'a falha da escrita do config aborta a adoção com o erro visível (não é engolida)',
    );
    assert.deepEqual(casca.configAtual(), antesConfig, 'config.json não mudou no disco');
    /* O `guarded` fiel (`study-backup-host.cjs:9-10` + `main.cjs:270`) persiste
       o estado corrente antes da operação; a adoção que falhou não grava o curso. */
    const estadoDepois = casca.estadoAtual();
    assert.equal(estadoDepois.courseId, antesEstado.courseId === '' ? 'Calculus I' : antesEstado.courseId,
      'estado no disco é o corrente da guarda, não o da adoção');
    assert.equal(Object.hasOwn(estadoDepois.courseStates || {}, 'materia-nova-1'), false,
      'a adoção que falhou não gravou estado do curso importado');
    assert.deepEqual((await casca.desk.getConfig()).visibleCourses.map((/** @type {any} */ c) => c.id).sort(), antesVisiveis,
      'cursosVivos/configGuardada da memória não mudaram');
    assert.equal(casca.gravacoesEstado(), 1, 'só o persist da guarda antes da operação; nada da adoção depois da falha');
    assert.equal(casca.gravacoesEstudo(), 0, 'não gravou notas depois da falha');
    assert.equal(casca.estudo.has('pdf-notes.json'), false, 'pdf-notes.json não foi tocado');
  } finally {
    casca.limpar();
    fs.rmSync(cofre.base, {recursive: true, force: true});
  }
});

test('shim real: adoção com id já em live.courses recusa err.course.importExists antes de gravar', async () => {
  const cofre = cofreSintetico(['Calculus I', 'Physics I']);
  const casca = await subirCasca({
    sufixo: 'adocao-repetida',
    vault: cofre.vault,
    estadoInicial: {courseId: '', activeCourseId: '', session: '', courseStates: {}, pdfs: []},
    configInicial: {vaultPath: cofre.vault, runtimePath: '', courses: [], hiddenCourses: [], desk: {}},
    pastaPaiPromocao: cofre.base,
  });
  try {
    await casca.desk.init();
    const antesConfig = casca.configAtual();
    const antesEstado = casca.estadoAtual();
    const antesVisiveis = (await casca.desk.getConfig()).visibleCourses.map((/** @type {any} */ c) => c.id).sort();
    const pasta = await casca.desk.backupPickFolder();
    const arquivo = await casca.desk.sharePickFile();
    casca.zerarContadores();
    casca.definirIdImportado('Physics I');
    await assert.rejects(
      () => casca.desk.shareImportCourse({file: arquivo, directory: pasta}),
      (/** @type {any} */ erro) => erro?.message === 'A matéria importada já existe.',
      'id que já está em live.courses é recusado com err.course.importExists (main.cjs:281)',
    );
    assert.deepEqual(casca.configAtual(), antesConfig, 'nada foi gravado no config.json');
    /* O `guarded` fiel (`study-backup-host.cjs:9-10` + `main.cjs:270`) persiste
       o estado corrente antes da operação; a adoção recusada não grava o curso. */
    const estadoDepois = casca.estadoAtual();
    assert.equal(estadoDepois.courseId, antesEstado.courseId === '' ? 'Calculus I' : antesEstado.courseId,
      'estado no disco é o corrente da guarda, não o da adoção');
    assert.equal(Object.hasOwn(estadoDepois.courseStates || {}, 'Physics I'), false,
      'a adoção recusada não gravou estado do curso importado');
    assert.deepEqual((await casca.desk.getConfig()).visibleCourses.map((/** @type {any} */ c) => c.id).sort(), antesVisiveis,
      'live.courses segue igual');
    assert.equal(casca.gravacoesEstado(), 1, 'só o persist da guarda antes da operação; nada depois da recusa');
    assert.equal(casca.gravacoesEstudo(), 0, 'não gravou notas');
    assert.equal(casca.estudo.has('pdf-notes.json'), false);
  } finally {
    casca.limpar();
    fs.rmSync(cofre.base, {recursive: true, force: true});
  }
});
