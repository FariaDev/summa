// @ts-check
/* Caderno R3 (backup/share): o `guarded` fiel (`study-backup-host.cjs:9-10`)
   roda sob `freeMutate` (`main.cjs:271`) e persiste o estado antes da operação;
   a prévia de restauração do porte lista os materiais da versão e a caixa de
   configurações (`backup-panel.mjs:511-541`) a partir do plano do Rust com a
   lista de cursos da config (`main.cjs:88,270`), não do `estadoEmMemoria`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarBackupShim} from '../casca-real/backup-shim.mjs';

/* ---- Fábrica: ordem `mutar` → guarda de ocupado → `persistir` → operação ---- */

/**
 * @param {{ocupado?: false | 'operacao' | 'lateral', mutarFalha?: Error | null, confirmar?: boolean, auto?: boolean}} [opcoes]
 */
function montarShim(opcoes = {}) {
  /** @type {string[]} */
  const eventos = [];
  /** @type {Record<string, any>} */
  const config = {
    destination: '/tmp/destino-caderno-r3',
    gitRoot: '/tmp/git-caderno-r3',
    ...(opcoes.auto ? {auto: true} : {}),
  };
  const status = {
    available: true, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
    auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: '',
  };
  const pastas = new Set(['/tmp/destino-caderno-r3', '/tmp/git-caderno-r3']);
  const shim = criarBackupShim({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      eventos.push(`invoke:${comando}`);
      if (comando === 'casca_copia_config_ler') return {...config};
      if (comando === 'casca_copia_status_ler') return {...status, auto: {...status.auto}};
      if (comando === 'casca_copia_status_gravar') { Object.assign(status, args.patch); return {...status}; }
      if (comando === 'casca_copia_listar') return [];
      if (comando === 'casca_copia_atividade') return 0;
      if (comando === 'casca_copia_guardar_destino') return args.alvo;
      if (comando === 'casca_copia_guardar_git') return args.alvo;
      if (comando === 'casca_copia_criar') {
        return {
          snapshotId: args.versaoId, path: `/tmp/destino-caderno-r3/snapshots/${args.versaoId}`,
          created: args.criadoIso, entries: 1, bytes: 10, excluded: 0, skippedBinary: 0,
          warnings: [], ms: 1,
          manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
        };
      }
      if (comando === 'casca_copia_podar') return {removed: []};
      if (comando === 'casca_copia_preparar') {
        return {
          planId: args.planId, snapshotId: args.versaoId,
          snapshotCreated: '2026-01-01T00:00:00.000Z', reason: 'manual',
          bytes: 10, entries: 1, replaced: [], created: ['a.txt'],
          external: ['external/mesa-config.json'], binariesIncluded: true,
          excluded: [], preserved: [], materials: [], materialCourses: [],
          materialsChanges: [], warnings: [], relocation: {from: '', to: '/tmp/casca', files: [], stale: []},
        };
      }
      if (comando === 'casca_copia_confirmar_restauracao') return opcoes.confirmar !== false;
      if (comando === 'casca_copia_aplicar') {
        return {applied: true, planId: args.planId, snapshotId: 'snap-caderno-r3', written: 1, backupOfReplaced: '', external: [], materials: [], materialCourses: [], materialsRemapped: []};
      }
      if (comando === 'casca_git_estado') return {available: false};
      if (comando === 'casca_git_enviar') return {pushed: true, remote: '', branch: 'main', error: ''};
      if (comando === 'casca_git_definir_remoto') return {url: args.url, insecure: false, reason: ''};
      if (comando === 'casca_pacote_exportar') {
        return {file: `${args.pastaDestino}/Matéria.mesa-materia`, bytes: 10, renamed: false, features: {}, counts: {}};
      }
      if (comando === 'casca_pacote_preparar') {
        return {
          destination: {dir: `${args.pastaDestino}/Matéria`, name: 'Matéria', renamed: false},
          counts: {files: 1, bytes: 1, materials: 0, learning: 0, conversations: 0, stores: 0},
          conversations: [], courseId: 'materia-nova',
        };
      }
      if (comando === 'casca_pacote_importar') {
        return {imported: true, destination: '/tmp/destino-caderno-r3/Matéria', courseId: 'materia-nova', materialsDir: '/tmp/destino-caderno-r3/Matéria/materiais', files: 1, record: {}, annotationsItems: []};
      }
      return undefined;
    },
    runtime: '/tmp/casca-caderno-r3',
    escolherPasta: async () => '/tmp/destino-caderno-r3',
    escolherArquivoMateria: async () => '/tmp/pacote-caderno-r3.mesa-materia',
    cursoAtivoId: () => 'curso-b1',
    cursos: () => [{id: 'curso-b1', name: 'Estudo (B.1)', path: '/tmp/curso-b1'}],
    ocupado: () => opcoes.ocupado || false,
    idioma: () => 'pt-BR',
    estatisticaSimples: async (/** @type {string} */ caminho) => (
      caminho.endsWith('.mesa-materia')
        ? {tamanho: 1, mtime_ms: 0, eh_arquivo: true}
        : {tamanho: 0, mtime_ms: 0, eh_arquivo: false}
    ),
    recarregarAposRestaurar: async () => ({}),
    adotarMaterial: async () => ({}),
    mutar: async (/** @type {string} */ rotulo, /** @type {() => Promise<any>} */ run) => {
      eventos.push(`mutar:${rotulo}`);
      if (opcoes.mutarFalha) throw opcoes.mutarFalha;
      return run();
    },
    persistir: async () => { eventos.push('persistir'); },
  });
  return {shim, eventos, config, pastas};
}

test('R3 guarded: os cinco fluxos guardados correm mutar(backup) → persistir → operação; os demais não', async () => {
  const {shim, eventos} = montarShim();
  await shim.metodos.backupRun({label: 'x'});
  const ordemCriar = eventos.indexOf('invoke:casca_copia_criar');
  assert.ok(eventos.includes('mutar:backup'), 'backupRun passa por freeMutate(backup): ' + eventos.join(','));
  assert.ok(eventos.indexOf('mutar:backup') < eventos.indexOf('persistir'), 'mutar antes de persistir');
  assert.ok(eventos.indexOf('persistir') < ordemCriar, 'persist() antes da operação: ' + eventos.join(','));

  eventos.length = 0;
  await shim.metodos.backupRestorePreview('snap-caderno-r3');
  assert.ok(eventos.includes('mutar:backup') && eventos.includes('persistir'), 'previa é guarded: ' + eventos.join(','));
  assert.ok(eventos.indexOf('mutar:backup') < eventos.indexOf('persistir'), 'mutar antes do persist na prévia');
  assert.ok(eventos.indexOf('persistir') < eventos.indexOf('invoke:casca_copia_preparar'), 'persist antes do preparar');

  assert.equal(shim.metodos.backupGitPush, undefined, 'backupGitPush saiu com o corte do Git (18/12)');

  eventos.length = 0;
  await shim.metodos.shareExportCourse({directory: '/tmp/destino-caderno-r3'});
  assert.ok(eventos.includes('mutar:backup') && eventos.includes('persistir'), 'exportar é guarded: ' + eventos.join(','));
  assert.ok(eventos.indexOf('persistir') < eventos.indexOf('invoke:casca_pacote_exportar'), 'persist antes de exportar');

  eventos.length = 0;
  await shim.metodos.sharePickFile();
  await shim.metodos.shareImportPreview({file: '/tmp/pacote-caderno-r3.mesa-materia', directory: '/tmp/destino-caderno-r3'});
  assert.deepEqual(eventos.filter((e) => e === 'mutar:backup' || e === 'persistir'), [], 'prévia de importação não é guarded, como no fiel');
  eventos.length = 0;
  await shim.metodos.shareImportCourse({file: '/tmp/pacote-caderno-r3.mesa-materia', directory: '/tmp/destino-caderno-r3'});
  assert.ok(eventos.includes('mutar:backup') && eventos.includes('persistir'), 'importar é guarded: ' + eventos.join(','));
  assert.ok(eventos.indexOf('persistir') < eventos.indexOf('invoke:casca_pacote_importar'), 'persist antes de importar');
});

test('R3 guarded: aplicar confirma no host antes de mutar; recusa no diálogo não passa pelo mutar/persistir', async () => {
  const recusado = montarShim({confirmar: false});
  const previa = await recusado.shim.metodos.backupRestorePreview('snap-caderno-r3');
  recusado.eventos.length = 0;
  const cancelado = await recusado.shim.metodos.backupRestoreApply(previa.planId, {materials: 'keep'});
  assert.deepEqual(cancelado, {cancelled: true, applied: false}, 'cancelar devolve exatamente o contrato fiel, sem campos extras');
  assert.deepEqual(recusado.eventos, ['invoke:casca_copia_confirmar_restauracao'], 'confirmação do host antes de qualquer mutação; recusado não muta nem persiste');
  assert.equal(recusado.eventos.some((e) => e.startsWith('invoke:casca_copia_aplicar')), false);

  const {shim, eventos} = montarShim({confirmar: true});
  const previa2 = await shim.metodos.backupRestorePreview('snap-caderno-r3');
  eventos.length = 0;
  const aplicado = await shim.metodos.backupRestoreApply(previa2.planId, {materials: 'keep'});
  assert.equal(aplicado.applied, true);
  assert.ok(eventos.includes('invoke:casca_copia_confirmar_restauracao'), 'confirmação nativa do host: ' + eventos.join(','));
  assert.ok(eventos.indexOf('invoke:casca_copia_confirmar_restauracao') < eventos.indexOf('mutar:backup'), 'confirmação antes do guarded (mutar)');
  assert.ok(eventos.includes('mutar:backup') && eventos.includes('persistir'), 'aplicar é guarded depois do sim: ' + eventos.join(','));
  assert.ok(eventos.indexOf('mutar:backup') < eventos.indexOf('persistir'), 'mutar antes do persist no aplicar');
  assert.ok(eventos.indexOf('persistir') < eventos.indexOf('invoke:casca_copia_aplicar'), 'persist antes de aplicar');
});

test('R3 guarded: ocupado recusa dentro da mutação (mutar antes de persistir/invoke); automático não persiste', async () => {
  const {shim, eventos} = montarShim({ocupado: 'operacao'});
  await assert.rejects(shim.metodos.backupRun({}), /Pare a resposta antes desta operação/);
  assert.equal(eventos[0], 'mutar:backup', 'a mutação é adquirida antes da guarda de ocupado: ' + eventos.join(','));
  assert.equal(eventos.includes('persistir'), false, 'ocupado não persiste');
  assert.equal(eventos.some((e) => e.startsWith('invoke:')), false, 'ocupado não chama o Rust');

  const auto = montarShim({auto: true});
  const resultado = await auto.shim.auto();
  assert.equal(resultado.ran, true);
  assert.ok(auto.eventos.includes('mutar:backup'), 'automático também é guarded: ' + auto.eventos.join(','));
  assert.equal(auto.eventos.includes('persistir'), false, 'automático usa persistState:false');
});

test('R3 guarded: mutar recusando a mutação Livre sobe a frase fiel sem persistir nem chamar o Rust', async () => {
  const ocupada = Object.assign(new Error('Aguarde a operação em andamento terminar.'), {code: 'BUSY'});
  const {shim, eventos} = montarShim({mutarFalha: ocupada});
  await assert.rejects(
    shim.metodos.shareExportCourse({directory: '/tmp/destino-caderno-r3'}),
    /Aguarde a operação em andamento terminar\./,
  );
  assert.deepEqual(eventos.filter((e) => e !== 'mutar:backup'), [], 'sem persistir e sem invoke quando a mutação Livre está ocupada');
});

/* ---- shim-boot real: captura r3par (config + estado sem courses) e guarda Livre ---- */

/**
 * Sobe o shim-boot real em modo config (semente do r3par) ou Livre.
 * @param {string} sufixo
 * @param {{livre?: boolean, chamadas?: Array<[string, any]>}} [opcoes]
 */
async function subirShimBoot(sufixo, opcoes = {}) {
  const chamadas = opcoes.chamadas || [];
  const pastas = new Set(['/tmp/curso-r3par']);
  let segurarGravacao = false;
  /** @type {Promise<any> | null} */
  let gravacaoPendente = null;
  /** @type {(() => void) | null} */
  let soltarPendente = null;
  globalThis.window = globalThis;
  globalThis.__summaB7 = {ajudantes, nucleos};
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR'], platform: 'MacIntel'}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-caderno-r3-${sufixo}`, estadoJson: null, pdf: null, medir: false,
          livre: opcoes.livre === true, tutorFake: false, tutorReal: false, tutorBinario: '',
          platform: 'darwin', systemLocale: 'pt-BR',
          ...(opcoes.livre ? {} : {estadoJson: JSON.stringify({
            theme: 'light', uiLanguage: 'pt-BR', chatWidth: 390,
            bounds: {x: 69, y: 49, width: 1191, height: 763},
            studyPlan: {tasks: [], notes: '', exams: [], examDismissedOn: ''}, releaseNotesSeen: '1.5.3',
          })}),
        };
      }
      if (comando === 'casca_config_ler') {
        return {
          existe: true, vault_existe: true,
          config: {
            vaultPath: '/tmp/vault-r3par',
            runtimePath: `/tmp/casca-caderno-r3-${sufixo}`,
            courses: [{id: 'curso-r3par', name: 'Estudo (B.1)', path: '/tmp/curso-r3par'}],
            hiddenCourses: [],
          },
          caminhos_cursos_existentes: ['/tmp/curso-r3par'],
        };
      }
      if (comando === 'casca_cursos_descobrir') return {cursos: []};
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_livros_listar') return [];
      if (comando === 'casca_stat_simples') {
        return {tamanho: pastas.has(args.caminho) ? 0 : 1, mtimeMs: 0, ehArquivo: !pastas.has(args.caminho)};
      }
      if (comando === 'casca_gravar_estado') {
        if (segurarGravacao && !gravacaoPendente) {
          gravacaoPendente = new Promise((resolver) => { soltarPendente = () => resolver(null); });
          return gravacaoPendente;
        }
        return null;
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_chat_pdf_concedidos') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return args.caminho;
      if (comando === 'casca_copia_recuperar') return [];
      if (comando === 'casca_copia_config_ler') {
        return {destination: '/tmp/destino-r3par', keep: 10, capacityGb: 0};
      }
      if (comando === 'casca_copia_status_ler') {
        return {available: true, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
          auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: ''};
      }
      if (comando === 'casca_copia_status_gravar') return null;
      if (comando === 'casca_copia_listar') return [];
      if (comando === 'casca_copia_criar') {
        return {
          snapshotId: args.versaoId, path: '/tmp/destino-r3par/snapshots/x', created: args.criadoIso,
          entries: 1, bytes: 10, excluded: 0, skippedBinary: 0, warnings: [], ms: 1,
          manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
        };
      }
      if (comando === 'casca_copia_podar') return {removed: []};
      if (comando === 'casca_copia_preparar') {
        return {
          planId: args.planId, snapshotId: args.versaoId, snapshotCreated: '2026-12-12T15:00:00.000Z',
          reason: 'manual', bytes: 120, entries: 12, replaced: ['a.txt'], created: ['b.txt'],
          external: ['external/mesa-config.json'], binariesIncluded: true, excluded: [], preserved: [],
          materials: [{
            courseId: 'curso-r3par', name: 'Estudo (B.1)', archiveBase: 'courses/Estudo (B.1)',
            from: '/tmp/curso-r3par', to: `/tmp/casca-caderno-r3-${sufixo}/courses/Estudo (B.1)`,
            files: 1, stale: false, unknown: false,
          }],
          materialCourses: [], materialsChanges: [], warnings: [], relocation: {from: '', to: '', files: [], stale: []},
        };
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?caderno-r3-${sufixo}`);
  return {
    desk: globalThis.window.desk,
    chamadas,
    segurarGravacao: (/** @type {boolean} */ v) => { segurarGravacao = v; },
    soltarGravacao: () => { soltarPendente?.(); soltarPendente = null; gravacaoPendente = null; },
  };
}

test('R3 prévia: com a semente r3par (cursos na config, estado sem courses) a prévia lista materiais e a caixa de config', async () => {
  const chamadas = [];
  const {desk} = await subirShimBoot('previa', {chamadas});
  await desk.init();
  await desk.backupRun({label: 'r3'});
  const criacao = chamadas.find(([c]) => c === 'casca_copia_criar');
  assert.ok(criacao, 'backupRun chamou o Rust');
  assert.equal('destino' in criacao[1], false, 'B1: destino é host-owned (mesa-backup.json), não do renderer');
  assert.equal('cursos' in criacao[1], false, 'B1: cursos vêm do config.json do host, não do estadoEmMemoria');
  const previa = await desk.backupRestorePreview('snap-20261212T150000000Z-abc123');
  assert.equal(previa.materials.length, 1, 'prévia lista os materiais da versão (backup-panel.mjs:511-520)');
  assert.equal(previa.materials[0].name, 'Estudo (B.1)');
  assert.equal(previa.materials[0].files, 1);
  assert.equal(previa.materials[0].currentPath, '/tmp/curso-r3par');
  assert.equal(previa.materials[0].currentExists, true, 'a pasta atual da matéria existe: caixa de remapeio desmarcada como na fiel');
  assert.equal(previa.materials[0].stale, false);
  assert.equal(previa.configAvailable, true, 'caixa "Restaurar também minhas configurações e matérias" (backup-panel.mjs:539)');
});

test('R3 guarded (shim real): durante mutação Livre o backup recusa com a frase fiel; durante backup a Livre recusa', async () => {
  const chamadas = [];
  const {desk, segurarGravacao, soltarGravacao} = await subirShimBoot('guarda', {livre: true, chamadas});
  await desk.init();
  chamadas.length = 0;

  /* 1) Mutação Livre em curso (`freeRename` esperando o persist) recusa o backup. */
  segurarGravacao(true);
  const renomeando = desk.freeRename('novo título');
  await new Promise((r) => setTimeout(r, 0));
  const criacaoAntes = chamadas.filter(([c]) => c === 'casca_copia_criar').length;
  await assert.rejects(
    desk.backupRun({label: 'durante rename'}),
    /Aguarde a operação em andamento terminar\./,
    'fiel main.cjs:270-271: backup guardado por freeMutate recusa mutação Livre em curso',
  );
  assert.equal(chamadas.filter(([c]) => c === 'casca_copia_criar').length, criacaoAntes, 'recusado sem chamar o Rust');
  soltarGravacao();
  segurarGravacao(false);
  await renomeando;

  /* 2) Backup em curso segura a mutação: a Livre recusa com a mesma frase. */
  let soltarBackup = /** @type {(() => void) | null} */ (null);
  const invokeOriginal = globalThis.__TAURI_INTERNALS__.invoke;
  const backupEmCurso = new Promise((r) => { soltarBackup = r; });
  globalThis.__TAURI_INTERNALS__.invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_copia_criar') {
      chamadas.push([comando, args]);
      await backupEmCurso;
      return {
        snapshotId: args.versaoId, path: '/tmp/destino-r3par/snapshots/x', created: args.criadoIso,
        entries: 1, bytes: 10, excluded: 0, skippedBinary: 0, warnings: [], ms: 1,
        manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
      };
    }
    return invokeOriginal(comando, args);
  };
  const rodandoBackup = desk.backupRun({label: 'segurando'});
  await new Promise((r) => setTimeout(r, 0));
  await assert.rejects(
    desk.freeRename('durante backup'),
    /Aguarde a operação em andamento terminar\./,
    'fiel study-backup-host.cjs:9: backup roda sob freeMutate e barra a mutação Livre',
  );
  soltarBackup?.();
  await rodandoBackup;
  globalThis.__TAURI_INTERNALS__.invoke = invokeOriginal;
});
