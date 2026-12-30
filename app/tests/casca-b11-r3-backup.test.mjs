// @ts-check
/* R3 (revisão geral B.11, P1): os métodos desk.* de backup/share não
   existiam no porte (o Proxy resolvia stub). Aqui a fábrica
   (backup-shim.mjs + backup-metodos-shim.mjs, espelhos do
   study-backup-host.cjs + backup-services.cjs fiéis) prova cada método
   sobre fakes nomeados de invoke/diálogos, com os textos e guardas
   fiéis; a segunda metade sobe o shim-boot inteiro (padrão do R2) e
   prova os 15 no `window.desk` real (corte 18/12 do Lucas: `backupGitPush`
   saiu com "Versionar no Git"; a prova do corte vive em
   casca-corte-git-backup.test.mjs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {criarBackupShim} from '../casca-real/backup-shim.mjs';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';

const catalogoBackup = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18nBackup = createI18n({catalogs: {'pt-BR': catalogoBackup('pt-BR'), en: catalogoBackup('en')}});
const textoBackup = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18nBackup.setLanguage(idioma);
  return i18nBackup.text(mensagem);
};

/* ---- Fábrica com fakes nomeados ---- */

/** @type {Array<[string, any]>} */
const chamadas = [];
/** @type {Record<string, any>} */
const configFalsa = {};
/** @type {Record<string, any>} */
const statusFalso = {
  available: false, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
  auto: {attemptedAt: '', snapshotId: '', error: ''},
};
let confirmarResposta = true;
/** @type {false | 'operacao' | 'lateral'} */
let ocupadoAtual = false;
/** @type {any[]} */
const materiaisAdotados = [];

const INFO_PASTA = {tamanho: 0, mtime_ms: 0, eh_arquivo: false};
const INFO_ARQUIVO = {tamanho: 10, mtime_ms: 0, eh_arquivo: true};
/** @type {Map<string, any>} */
const mapaEstatistico = new Map([
  ['/tmp/pasta-escolhida-r3', INFO_PASTA],
  ['/tmp/destino-export-r3', INFO_PASTA],
  ['/tmp/materiais-r3', INFO_PASTA],
  ['/tmp/pacote-r3.mesa-materia', INFO_ARQUIVO],
]);

/** @param {string} comando @param {any} args */
async function invokeFalso(comando, args) {
  chamadas.push([comando, args]);
  switch (comando) {
    case 'casca_copia_config_ler': return {...configFalsa};
    case 'casca_copia_config_gravar': Object.assign(configFalsa, JSON.parse(args.texto)); return {...configFalsa};
    case 'casca_copia_status_ler': return {...statusFalso, auto: {...statusFalso.auto}};
    case 'casca_copia_status_gravar': Object.assign(statusFalso, args.patch); return {...statusFalso};
    case 'casca_copia_listar':
      return [{snapshotId: 'snap-20260101', created: '2026-01-01T00:00:00.000Z', reason: 'manual', label: '', entries: 3, bytes: 120}];
    case 'casca_copia_conferir':
      return {okay: true, errors: [], missing: [], divergent: [], extras: [], checked: 3, bytes: 120};
    case 'casca_copia_guardar_destino': return args.alvo;
    case 'casca_copia_atividade': return 0;
    case 'casca_copia_criar':
      return {
        snapshotId: args.versaoId, path: `/tmp/backup-r3/snapshots/${args.versaoId}`,
        created: args.criadoIso, entries: 3, bytes: 120, excluded: 1, skippedBinary: 0,
        warnings: [], ms: 5,
        manifest: {
          id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo,
          counts: {entries: 3, bytes: 120},
        },
      };
    case 'casca_copia_podar': return {removed: []};
    case 'casca_copia_preparar':
      return {
        planId: args.planId, snapshotId: args.versaoId,
        snapshotCreated: '2026-01-01T00:00:00.000Z', reason: 'manual',
        bytes: 120, entries: 2, replaced: ['a.txt'], created: ['b.txt'],
        external: ['external/mesa-config.json'], binariesIncluded: true,
        excluded: [], preserved: [],
        materials: [{courseId: 'curso-r3', name: 'Matéria R3', archiveBase: 'courses/Matéria R3', from: '/tmp/materiais-r3', to: '/tmp/casca-r3/courses/Matéria R3', files: 1, stale: false, unknown: false}],
        materialCourses: [], materialsChanges: [], warnings: ['um aviso'],
        relocation: {from: '', to: '/tmp/casca-r3', files: [], stale: []},
      };
    case 'casca_copia_confirmar_restauracao': return confirmarResposta;
    case 'casca_copia_aplicar':
      return {
        applied: true, planId: args.planId, snapshotId: 'snap-20260101', written: 2,
        backupOfReplaced: '/tmp/pre-r3', external: [], materials: [], materialCourses: [], materialsRemapped: [],
      };
    case 'casca_copia_cancelar': return {cancelled: true, planId: args.planId};
    case 'casca_copia_recuperar': return [];
    case 'casca_pacote_exportar':
      return {file: `${args.pastaDestino}/Matéria R3.mesa-materia`, bytes: 999, renamed: false, features: {materials: true, conversations: args.incluirConversas === true}, counts: {files: 5, bytes: 999, conversations: 0}};
    case 'casca_pacote_preparar':
      return {
        destination: {dir: `${args.pastaDestino}/Matéria`, name: 'Matéria', renamed: false},
        counts: {files: 2, bytes: 10, materials: 1, learning: 0, conversations: 2, stores: 0},
        conversations: [
          {archivePath: 'payload/conversations/claude/claude-1.json', engine: 'claude', originalName: 'claude-1.json', transcript: {preview: 'oi'}},
          {archivePath: 'payload/conversations/pi/pi-1.jsonl', engine: 'pi', originalName: 'pi-1.jsonl', transcript: {preview: 'pi antigo'}},
        ],
        courseId: 'materia-nova-r3',
      };
    case 'casca_pacote_importar':
      return {
        imported: true, destination: '/tmp/destino-r3/Matéria', courseId: 'materia-r3-nova', importId: 'import-r3',
        materialsDir: '/tmp/destino-r3/Matéria/materiais', learningDir: '/tmp/destino-r3/Matéria/estudo',
        storeDir: '/tmp/destino-r3/Matéria/mesa', conversationsDir: '/tmp/destino-r3/Matéria/conversas',
        files: 2, record: {},
        annotationsItems: [{id: 'n1', kind: 'nota', quote: 'q', note: 'n', ref: {name: 'a.pdf', rel: 'a.pdf', path: '/tmp/destino-r3/Matéria/materiais/a.pdf', page: 1}}],
      };
    case 'casca_abrir_pasta': return '';
    case 'casca_stat_simples': return mapaEstatistico.get(args.caminho) ?? null;
    default: throw new Error(`comando fake inesperado: ${comando}`);
  }
}

const backup = criarBackupShim({
  invoke: invokeFalso,
  runtime: '/tmp/casca-r3',
  escolherPasta: async () => '/tmp/pasta-escolhida-r3',
  escolherArquivoMateria: async () => '/tmp/pacote-r3.mesa-materia',
  cursoAtivoId: () => 'curso-r3',
  cursos: () => [{id: 'curso-r3', name: 'Matéria R3', path: '/tmp/materiais-r3'}],
  ocupado: () => ocupadoAtual,
  idioma: () => 'pt-BR',
  estatisticaSimples: async (caminho) => mapaEstatistico.get(caminho) ?? null,
  recarregarAposRestaurar: async () => ({courses: [], marcador: 'apos-restaurar'}),
  adotarMaterial: async (resultado) => {
    materiaisAdotados.push(resultado);
    return {courses: [], marcador: 'adotado'};
  },
});

test('R3: os 15 métodos desk.* existem na fábrica (backupGitPush saiu no corte 18/12)', () => {
  for (const nome of [
    'backupStatus', 'backupList', 'backupPickFolder', 'backupConfig', 'backupRun',
    'backupVerify', 'backupRestorePreview', 'backupRestoreApply', 'backupRestoreCancel',
    'backupActiveCourse', 'sharePickFile', 'shareExportCourse',
    'shareImportPreview', 'shareImportCourse', 'backupOpenFolder',
  ]) {
    assert.equal(typeof backup.metodos[nome], 'function', `${nome} é função`);
  }
  assert.equal(backup.metodos.backupGitPush, undefined, 'backupGitPush não existe mais');
});

test('R3: status sem destino é honesto; pickFolder autoriza e backupConfig guarda o destino', async () => {
  const antes = await backup.metodos.backupStatus();
  assert.equal(antes.available, false);
  assert.deepEqual(antes.versions, []);
  assert.equal(antes.settings.keep, 10);
  await assert.rejects(backup.metodos.backupConfig({destination: '/tmp/outra-r3'}), /Escolha a pasta pelo botão da Summa/);
  const escolhida = await backup.metodos.backupPickFolder();
  assert.equal(escolhida, '/tmp/pasta-escolhida-r3');
  await backup.metodos.backupConfig({destination: escolhida, keep: 3});
  assert.ok(chamadas.some(([c, a]) => c === 'casca_copia_guardar_destino' && a.alvo === escolhida), 'guardou o destino no Rust');
  assert.equal(configFalsa.destination, escolhida);
  assert.equal(configFalsa.keep, 3);
  const guardarAntes = chamadas.filter(([c, a]) => c === 'casca_copia_guardar_destino' && a.alvo === escolhida).length;
  await backup.metodos.backupConfig({destination: escolhida, keep: 3});
  const guardarDepois = chamadas.filter(([c, a]) => c === 'casca_copia_guardar_destino' && a.alvo === escolhida).length;
  assert.equal(guardarDepois, guardarAntes + 1, 'BAIXO #2: revalidar o destino já guardado também chama casca_copia_guardar_destino para consumir o token do picker');
  assert.equal(configFalsa.destination, escolhida);
  assert.equal(configFalsa.keep, 3);
  const depois = await backup.metodos.backupStatus();
  assert.equal(depois.available, true);
  assert.equal(depois.versions.length, 1);
  assert.equal(depois.last.id, 'snap-20260101');
  await assert.rejects(backup.metodos.backupConfig('não-objeto'), /Configuração inválida/);
});

test('R3: backupRun cria pelo Rust, poda e grava status (sem versionar no Git)', async () => {
  const criado = await backup.metodos.backupRun({label: 'teste r3'});
  assert.match(criado.snapshotId, /^snap-\d{8}T\d{6}\d{3}Z-[0-9a-f]{6}$/);
  assert.ok(!('git' in criado), 'resultado do backup não tem campo git');
  const chamadaCriar = chamadas.find(([c]) => c === 'casca_copia_criar');
  assert.equal(chamadaCriar[1].rotulo, 'teste r3');
  assert.equal(chamadaCriar[1].externos[0].ref, 'mesa-config.json');
  assert.equal('destino' in chamadaCriar[1], false, 'B1: destino é host-owned (mesa-backup.json)');
  assert.equal('cursos' in chamadaCriar[1], false, 'B1: cursos vêm do config.json do host');
  assert.ok(chamadas.some(([c, a]) => c === 'casca_copia_podar' && a.manter === 3 && a.proteger[0] === criado.snapshotId), 'podou mantendo 3 protegendo a nova');
  assert.equal(statusFalso.lastSnapshotId, criado.snapshotId);
});

test('R3: verify passa o id ao Rust e activeCourse resolve pela lista, com fallback Livre', async () => {
  const verificado = await backup.metodos.backupVerify('snap-20260101');
  assert.equal(verificado.okay, true);
  assert.equal(verificado.ok, true, 'o painel lê result.ok (contrato fiel); sem o mapeamento, íntegra virava "Versão com problema:" vazia');
  assert.equal(verificado.snapshotId, 'snap-20260101');
  assert.ok(chamadas.some(([c, a]) => c === 'casca_copia_conferir' && a.versaoId === 'snap-20260101'));
  const ativo = await backup.metodos.backupActiveCourse();
  assert.deepEqual(ativo, {id: 'curso-r3', name: 'Matéria R3', path: '/tmp/materiais-r3'});
});

test('R3: restaurar — prévia decora materiais, cancelamento na confirmação não aplica, aplicação recarrega', async () => {
  const previa = await backup.metodos.backupRestorePreview('snap-20260101');
  assert.equal(previa.snapshotId, 'snap-20260101');
  assert.equal(previa.materials[0].currentPath, '/tmp/materiais-r3');
  assert.equal(previa.materials[0].currentExists, true, 'a pasta do curso existe no mapa estatístico fake');
  assert.deepEqual(previa.replaced, ['a.txt']);
  assert.equal(previa.configAvailable, true);
  assert.equal(typeof previa.planId, 'string');

  confirmarResposta = false;
  const cancelado = await backup.metodos.backupRestoreApply(previa.planId, {materials: 'keep'});
  assert.deepEqual(cancelado, {cancelled: true, applied: false}, 'cancelar no diálogo nativo do host devolve exatamente {cancelled, applied}');
  assert.ok(chamadas.some(([c, a]) => c === 'casca_copia_confirmar_restauracao' && a.runtime === '/tmp/casca-r3' && a.planId === previa.planId), 'confirmação nativa do host recebe runtime e planId preparados');
  assert.ok(!chamadas.some(([c]) => c === 'casca_copia_aplicar'), 'cancelar no diálogo não chama casca_copia_aplicar');

  confirmarResposta = true;
  const aplicado = await backup.metodos.backupRestoreApply(previa.planId, {materials: 'keep', restoreConfig: true});
  assert.equal(aplicado.applied, true);
  assert.equal(aplicado.data.marcador, 'apos-restaurar', 'recarrega a casca após restaurar');
  assert.deepEqual(aplicado.restoreWarnings, ['um aviso'], 'avisos da prévia voltam no resultado');
  const indiceAplicar = chamadas.findIndex(([c]) => c === 'casca_copia_aplicar');
  assert.ok(indiceAplicar > 0 && chamadas[indiceAplicar - 1][0] === 'casca_copia_confirmar_restauracao', 'confirmação nativa do host vem antes do casca_copia_aplicar');
  const cancelamento = await backup.metodos.backupRestoreCancel(previa.planId);
  assert.equal(cancelamento.cancelled, true);
  await assert.rejects(backup.metodos.backupRestoreApply('inexistente', {}), /prévia não encontrada: inexistente/);
});

test('R3: share — exportar, prévia e importar registram o curso e mantêm as notas', async () => {
  const exportado = await backup.metodos.shareExportCourse({
    directory: '/tmp/pasta-escolhida-r3', conversations: true,
  });
  assert.match(exportado.file, /\.mesa-materia$/);
  assert.equal(exportado.features.conversations, true);
  const chamadaExport = chamadas.find(([c]) => c === 'casca_pacote_exportar');
  assert.ok(chamadaExport, 'exportar invocou o Rust');
  assert.deepEqual(Object.keys(chamadaExport[1]).sort(), ['cursoId', 'incluirConversas', 'nomeArquivo', 'pastaDestino']);
  assert.equal(chamadaExport[1].cursoId, 'curso-r3');
  assert.equal(chamadaExport[1].nomeArquivo, 'Matéria R3');
  assert.equal(chamadaExport[1].pastaDestino, '/tmp/pasta-escolhida-r3');
  assert.equal(chamadaExport[1].incluirConversas, true);
  const infoGuardada = mapaEstatistico.get('/tmp/pasta-escolhida-r3');
  mapaEstatistico.delete('/tmp/pasta-escolhida-r3');
  await assert.rejects(backup.metodos.shareExportCourse({
    directory: '/tmp/pasta-escolhida-r3',
  }), /Pasta não encontrada: \/tmp\/pasta-escolhida-r3/);
  mapaEstatistico.set('/tmp/pasta-escolhida-r3', infoGuardada);

  const escolhida = await backup.metodos.sharePickFile();
  assert.equal(escolhida, '/tmp/pacote-r3.mesa-materia');
  const previa = await backup.metodos.shareImportPreview({file: escolhida, directory: '/tmp/pasta-escolhida-r3'});
  assert.equal(previa.destination.name, 'Matéria');
  assert.equal(previa.counts.conversations, 1, 'conversa Pi antiga não conta na prévia');
  assert.equal(previa.conversations.length, 1);
  assert.equal(previa.conversations[0].engine, 'claude');
  assert.equal(previa.conversations[0].transcript.preview, 'oi');
  assert.equal(previa.conversations.some((/** @type {any} */ c) => c.engine === 'pi'), false, 'Pi antigo (jsonl) cortado na prévia');
  await assert.rejects(backup.metodos.shareImportPreview({file: '/tmp/nao-pacote-r3.mesa-materia', directory: '/tmp/pasta-escolhida-r3'}), /Escolha o pacote pelo botão da Summa/);

  const importado = await backup.metodos.shareImportCourse({file: escolhida, directory: '/tmp/pasta-escolhida-r3'});
  assert.equal(importado.course.id, 'materia-r3-nova');
  assert.equal(importado.importId, 'import-r3', 'importId do host segue no resultado para a adoção');
  assert.equal(materiaisAdotados.length, 1, 'o curso importado foi registrado');
  assert.equal(importado.data.marcador, 'adotado');
  assert.equal(importado.annotationsItems[0].note, 'n', 'anotações do pacote seguem na resposta');
  const chamadaImportar = chamadas.find(([c]) => c === 'casca_pacote_importar');
  assert.ok(chamadaImportar, 'importar invocou o Rust');
  assert.deepEqual(Object.keys(chamadaImportar[1]).sort(), ['arquivo', 'nome', 'pastaDestino']);
  for (const [, args] of chamadas.filter(([c]) => c === 'casca_pacote_preparar')) {
    assert.deepEqual(Object.keys(args).sort(), ['arquivo', 'nome', 'pastaDestino']);
    assert.equal('runtime' in args, false);
  }
  assert.equal('runtime' in chamadaImportar[1], false);
  assert.equal('runtime' in chamadaExport[1], false);
});

test('R3: guardas de ocupado — operação e lateral barram fiéis antes do Rust', async () => {
  ocupadoAtual = 'operacao';
  await assert.rejects(backup.metodos.backupRun({}), /Pare a resposta antes desta operação/);
  ocupadoAtual = 'lateral';
  await assert.rejects(backup.metodos.backupRun({}), (/** @type {any} */ erro) => {
    /* Fiel `main.cjs:270` (`message('err.sidechat.busy')`), `pt-BR.json:1028` / `en.json:1028`. */
    assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.busy', args: {}});
    assert.equal(textoBackup('pt-BR', erro.message), 'Pare a resposta da conversa à parte antes de fazer isso.');
    assert.equal(textoBackup('en', erro.message), 'Stop the side chat reply first.');
    return true;
  });
  ocupadoAtual = false;
});

test('R3: abrir pasta — só pasta autorizada por pick; automática segue a decisão fiel', async () => {
  const aberta = await backup.metodos.backupOpenFolder('/tmp/pasta-escolhida-r3');
  assert.equal(aberta, '');
  await assert.rejects(backup.metodos.backupOpenFolder('/tmp/nao-autorizada-r3'), /Escolha a pasta pelo botão da Summa/);

  await backup.metodos.backupConfig({auto: true});
  statusFalso.lastBackupAt = '';
  const automatica = await backup.auto();
  assert.equal(automatica.ran, true);
  assert.equal(automatica.ok, true);
  await backup.metodos.backupConfig({auto: false});
  const desligada = await backup.auto();
  assert.equal(desligada.ran, false);
  assert.equal(desligada.why, 'automático desligado');
});

/* ---- Fiação no shim-boot (window.desk real, invoke fake) ---- */

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
/** @type {Map<string, string>} */
const arquivosDesk = new Map();
/** @type {Array<Record<string, any>>} */
const escolhasDeskR3 = [];
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-r3', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_escolher') {
      escolhasDeskR3.push(args);
      if (args.tipo === 'pasta' || args.tipo === 'pasta-criar') return {caminho: '/tmp/pasta-desk-r3', nativo: true};
      if (args.tipo === 'mesa-materia') return {caminho: '/tmp/pacote-desk-r3.mesa-materia', nativo: true};
      return {caminho: null, nativo: true};
    }
    if (comando === 'casca_confirmar') return false;
    if (comando === 'casca_stat_simples') {
      const info = String(args.caminho).endsWith('.mesa-materia') ? INFO_ARQUIVO : INFO_PASTA;
      return {tamanho: info.tamanho, mtimeMs: info.mtime_ms, ehArquivo: info.eh_arquivo};
    }
    if (comando === 'casca_copia_recuperar') return [];
    if (comando === 'casca_copia_atividade') return 0;
    if (comando === 'casca_copia_config_ler') return {destination: '/tmp/pasta-desk-r3', keep: 10, capacityGb: 0};
    if (comando === 'casca_copia_status_ler') return {...statusFalso, auto: {...statusFalso.auto}};
    if (comando === 'casca_copia_status_gravar') return undefined;
    if (comando === 'casca_copia_listar') return [];
    if (comando === 'casca_estudo_ler') {
      if (!['pdf-notes.json', 'chat-library.json', 'tutor-sessoes.json'].includes(args.nome)) return null;
      return arquivosDesk.get(args.nome) ?? null;
    }
    if (comando === 'casca_estudo_gravar') { arquivosDesk.set(args.nome, args.texto); return undefined; }
    if (comando === 'casca_gravar_estado') return undefined;
    if (comando === 'casca_copia_criar') {
      return {
        snapshotId: args.versaoId, path: '/tmp/pasta-desk-r3/snapshots/x', created: args.criadoIso,
        entries: 1, bytes: 10, excluded: 0, skippedBinary: 0, warnings: [], ms: 1,
        manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 10}},
      };
    }
    if (comando === 'casca_copia_podar') return {removed: []};
    if (comando === 'casca_pacote_preparar') {
      return {
        destination: {dir: '/tmp/pasta-desk-r3/Matéria', name: 'Matéria', renamed: false},
        counts: {files: 1, bytes: 10, materials: 0, learning: 0, conversations: 0, stores: 0},
        conversations: [], courseId: 'materia-desk-r3',
      };
    }
    return undefined;
  },
};

/* O shim-boot segue o locale do sistema como a fiel (R5); este teste
   supõe a UI em pt-BR, então fixa o navigator antes do import. */
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR'], platform: 'MacIntel'}, configurable: true});
await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('R3: window.desk expõe os 15 métodos de backup/share (sem stub do Proxy)', async () => {
  for (const nome of [
    'backupStatus', 'backupList', 'backupPickFolder', 'backupConfig', 'backupRun',
    'backupVerify', 'backupRestorePreview', 'backupRestoreApply', 'backupRestoreCancel',
    'backupActiveCourse', 'sharePickFile', 'shareExportCourse',
    'shareImportPreview', 'shareImportCourse', 'backupOpenFolder',
  ]) {
    assert.equal(typeof desk[nome], 'function', `${nome} é função no window.desk`);
  }
  const status = await desk.backupStatus();
  assert.equal(status.available, true, 'destino configurado no fake → disponível');
  assert.equal(await desk.backupPickFolder(), '/tmp/pasta-desk-r3');
  assert.equal(await desk.sharePickFile(), '/tmp/pacote-desk-r3.mesa-materia');
  assert.equal(escolhasDeskR3.find((args) => args.tipo === 'pasta-criar')?.campo, 'backup', 'pasta de backup pede campo backup');
  assert.equal(escolhasDeskR3.find((args) => args.tipo === 'mesa-materia')?.campo, 'pacote', 'pacote pede campo pacote');
  const criado = await desk.backupRun({label: 'via desk'});
  assert.match(criado.snapshotId, /^snap-/);
  const previa = await desk.shareImportPreview({file: '/tmp/pacote-desk-r3.mesa-materia', directory: '/tmp/pasta-desk-r3'});
  assert.equal(previa.destination.name, 'Matéria');
});

test('R3: window.desk.backupRun sem destino configurado rejeita com o texto fiel (não resolve stub)', async () => {
  const comandoOriginal = globalThis.__TAURI_INTERNALS__.invoke;
  globalThis.__TAURI_INTERNALS__.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_copia_config_ler') return {};
    return comandoOriginal(comando, args);
  };
  try {
    await assert.rejects(desk.backupRun({}), /Escolha a pasta de backup/);
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = comandoOriginal;
  }
});

test('R3: backupOpenFolder abre o destino com o stat serializado pelo Rust', async () => {
  const pasta = '/tmp/pasta-desk-r3';
  const abertas = [];
  const comandoOriginal = globalThis.__TAURI_INTERNALS__.invoke;
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_stat_simples' && args.caminho === pasta) {
      return {tamanho: 0, mtimeMs: 0, ehArquivo: false};
    }
    if (comando === 'casca_abrir_pasta') {
      abertas.push(args.caminho);
      return '';
    }
    return comandoOriginal(comando, args);
  };
  try {
    assert.equal(await desk.backupOpenFolder(pasta), '');
    assert.deepEqual(abertas, [pasta]);
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = comandoOriginal;
  }
});
