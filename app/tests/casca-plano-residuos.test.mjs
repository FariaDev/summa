// @ts-check
/* Resíduos do Plano (inventário A16/A17/A18):
   - A17: Backup/Compartilhar no boot tira a matéria ativa e a lista de
     cursos da config (`boot-host.mts:124,127` + `main.cjs:88,270` +
     `study-backup-host.cjs:51` + `backup-services.cjs:558`), não de
     `estadoEmMemoria.courses` (vazio no boot).
   - A16: `save` filtra `value.pdfs` contra o `allowed` do leitor
     (`desk-state-host.cjs:34`), cortando no teto de 2 painéis.
   - A18: o `reset` da abertura (`course-state-host.cjs:233`) só repõe
     painel restaurado que existe no disco (`fs.existsSync` fiel; no porte
     o `casca_stat_simples` do Rust). */
import test from 'node:test';
import assert from 'node:assert/strict';

/** @type {Array<[string, any]>} */
let comandos = [];
/** @type {Record<string, any>} */
let ultimoEstado = {};

/**
 * Sobe uma instância nova do shim real com invoke fake.
 * @param {string} sufixo
 * @param {(comando: string, args: any) => Promise<any> | any} extra
 */
async function subirShim(sufixo, extra) {
  comandos = [];
  ultimoEstado = {};
  globalThis.window = globalThis;
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_livros_listar') return [];
      if (comando === 'casca_chat_pdf_concedidos') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_gravar_estado') {
        ultimoEstado = JSON.parse(args.estadoJson);
        return null;
      }
      if (comando === 'ler_pdf') return Buffer.from('%PDF').toString('base64');
      return extra(comando, args);
    },
  };
  await import(`../casca-real/shim-boot.mjs?plano-residuos-${sufixo}`);
  return {desk: globalThis.window.desk};
}

test('A17: Backup/Compartilhar usa a matéria ativa e a lista de cursos da config no boot', async () => {
  const cursos = [
    {id: 'calc', name: 'Cálculo', path: '/materias/calc'},
    {id: 'fis', name: 'Física', path: '/materias/fis'},
  ];
  const {desk} = await subirShim('a17', (comando, args) => {
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-plano-residuos-a17', medir: false, pdf: null, livre: false,
        tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
        estadoJson: JSON.stringify({activeCourseId: 'calc', courseId: 'calc', pdfs: [], session: 'sessao-a17'}),
      };
    }
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: true, config: {courses: cursos}};
    }
    if (comando === 'casca_stat_simples') return {tamanho: 0, mtimeMs: 0, ehArquivo: false};
    if (comando === 'casca_copia_config_ler') return {destination: '/tmp/destino-a17', keep: 10};
    if (comando === 'casca_copia_guardar_destino') return args.alvo;
    if (comando === 'casca_copia_status_ler') {
      return {available: true, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
        auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: ''};
    }
    if (comando === 'casca_copia_status_gravar') return null;
    if (comando === 'casca_copia_criar') {
      return {
        snapshotId: args.versaoId, path: '/tmp/destino-a17/snap', created: args.criadoIso,
        entries: 1, bytes: 10, excluded: 0, skippedBinary: 0, warnings: [], ms: 1,
        manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
      };
    }
    if (comando === 'casca_copia_podar') return {removed: []};
    if (comando === 'casca_copia_recuperar') return [];
    if (comando === 'casca_pacote_exportar') {
      return {file: `${args.pastaDestino}/${args.nomeArquivo}.mesa-materia`, bytes: 1, renamed: false, features: {}, counts: {}};
    }
    return undefined;
  });

  const dados = await desk.init();
  assert.equal(dados.courseId, 'calc');
  const ativo = await desk.backupActiveCourse();
  assert.deepEqual(ativo, {id: 'calc', name: 'Cálculo', path: '/materias/calc'});
  await desk.backupRun({label: 'a17'});
  const criacao = comandos.find(([c]) => c === 'casca_copia_criar');
  assert.ok(criacao, 'backupRun chamou o Rust');
  assert.equal('destino' in criacao[1], false, 'B1: destino é host-owned (mesa-backup.json), não do renderer');
  assert.equal('cursos' in criacao[1], false, 'B1: cursos vêm do config.json do host, não do estadoEmMemoria vazio');
  await desk.shareExportCourse({directory: '/tmp/destino-a17'});
  const exportacao = comandos.find(([c]) => c === 'casca_pacote_exportar');
  assert.ok(exportacao, 'shareExportCourse chamou o Rust');
  assert.equal(exportacao[1].cursoId, 'calc');
  assert.equal(exportacao[1].nomeArquivo, 'Cálculo');
  assert.deepEqual(Object.keys(exportacao[1]).sort(), ['cursoId', 'incluirConversas', 'nomeArquivo', 'pastaDestino'],
    'exportar não manda runtime/cursoNome/materiaisDir/estudoDir: o host deriva do curso_id');
});

test('A16: save filtra value.pdfs contra o allowed do leitor e sanitiza os painéis', async () => {
  const BIBLIOTECA = '/materias/prova.pdf';
  const DIALOGO = '/fora/Escolhido.pdf';
  const NAO_AUTORIZADO = '/cofre/NuncaAberto.pdf';
  const {desk} = await subirShim('a16', (comando, args) => {
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-plano-residuos-a16', medir: false, pdf: BIBLIOTECA, livre: false,
        tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
        estadoJson: JSON.stringify({pdfs: [{path: BIBLIOTECA, page: 1, zoom: 1}], courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'sessao-a16'}),
      };
    }
    if (comando === 'casca_abrir_pdf') return {name: 'Escolhido.pdf', path: DIALOGO};
    if (comando === 'casca_stat_simples') return {tamanho: 1, mtimeMs: 0, ehArquivo: true};
    return undefined;
  });

  await desk.init();
  assert.deepEqual(await desk.openPDF(), {name: 'Escolhido.pdf', path: DIALOGO});
  await desk.save({
    pdfs: [
      {path: BIBLIOTECA, page: 4, zoom: 1.5, rotation: 90, scrollX: '12', scrollY: 0, invert: 1, minimized: 0},
      {path: DIALOGO, page: 2, zoom: 1, rotation: 45},
      {path: NAO_AUTORIZADO, page: 9, zoom: 1, rotation: 0},
    ],
  });
  assert.deepEqual(ultimoEstado.pdfs, [
    {path: BIBLIOTECA, page: 4, zoom: 1.5, rotation: 90, scrollX: 12, scrollY: 0, invert: true, minimized: false},
    {path: DIALOGO, page: 2, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false},
  ], 'painel não autorizado não entra e os autorizados saem sanitizados (teto 2)');
  await desk.save({pdfs: [{path: NAO_AUTORIZADO, page: 1, zoom: 1}]});
  assert.deepEqual(ultimoEstado.pdfs, [], 'PDF só no value.pdfs não é autorizado pelo save');
  await desk.save({pdfs: [{path: NAO_AUTORIZADO, page: 1, zoom: 1}, {path: DIALOGO, page: 3, zoom: 1}]});
  assert.deepEqual(ultimoEstado.pdfs.map((/** @type {any} */ p) => p.path), [DIALOGO], 'o autorizado ao lado do não autorizado fica');
});

test('A18: reset só repõe painel restaurado que existe no disco (como o fs.existsSync fiel)', async () => {
  const EXISTE = '/materias/existe.pdf';
  const AUSENTE = '/materias/sumiu.pdf';
  const {desk} = await subirShim('a18', (comando, args) => {
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-plano-residuos-a18', medir: false, pdf: null, livre: false,
        tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
        estadoJson: JSON.stringify({
          pdfs: [{path: EXISTE, page: 1, zoom: 1}, {path: AUSENTE, page: 1, zoom: 1}],
          courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'sessao-a18',
        }),
      };
    }
    if (comando === 'casca_stat_simples') {
      if (args.caminho === EXISTE) return {tamanho: 4, mtimeMs: 0, ehArquivo: true};
      return null;
    }
    return undefined;
  });

  await desk.init();
  await assert.rejects(desk.readPDF(AUSENTE), /Escolha um PDF|Choose a PDF/, 'painel restaurado ausente não é autorizado');
  assert.deepEqual(await desk.readPDF(EXISTE), new TextEncoder().encode('%PDF'), 'painel restaurado existente segue autorizado');
  await desk.save({
    pdfs: [
      {path: EXISTE, page: 2, zoom: 1},
      {path: AUSENTE, page: 1, zoom: 1},
    ],
  });
  assert.deepEqual(ultimoEstado.pdfs.map((/** @type {any} */ p) => p.path), [EXISTE], 'o ausente não volta ao estado salvo');
});
