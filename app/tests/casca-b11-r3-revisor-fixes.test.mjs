// @ts-check
/* B.11 R3 revisor fixes (REVISAO-MERGES-R3-ATTACH.md, P1-1 + P2-1..P2-6):
   testes nomeados por achado para as correções da revisão somente-leitura
   dos merges R3 backup/share e attachChatPDF. O lado JS prova textos,
   fiação do shim e resíduo do PARIDADE; o comportamento da guarda do
   restoreConfig, das frases do Rust, do journal e do diálogo nativo é
   provado pelos testes Rust nomeados correspondentes (restauracao.rs e
   janela.rs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {criarBackupShim} from '../casca-real/backup-shim.mjs';
import {mensagemBackup} from '../casca-real/backup-textos.mjs';

test('revisor P2-1: err.zip.inflate em inglês é o texto fiel (corrupted zip)', () => {
  assert.equal(
    mensagemBackup('en', 'err.zip.inflate', {name: 'aula.zip', detail: 'boom'}),
    'corrupted zip (inflate of aula.zip): boom',
  );
  assert.equal(
    mensagemBackup('pt-BR', 'err.zip.inflate', {name: 'aula.zip', detail: 'boom'}),
    'zip corrompido (inflate de aula.zip): boom',
  );
});

test('revisor P2-4: as 4 chaves err.pkg.local*/sessionOutside entram na tabela pt/en', () => {
  assert.equal(
    mensagemBackup('pt-BR', 'err.pkg.localInvalid', {name: 'config.json', received: '42'}),
    'Dados locais config.json inválidos: recebido 42; esperado object. Importação não aplicada.',
  );
  assert.equal(
    mensagemBackup('en', 'err.pkg.localInvalid', {name: 'config.json', received: '42'}),
    'Local data config.json is invalid: received 42; expected object. The import was not applied.',
  );
  assert.equal(
    mensagemBackup('pt-BR', 'err.pkg.localSymlink', {name: 'x.json'}),
    'Dados locais x.json são um link simbólico; importação não aplicada.',
  );
  assert.equal(
    mensagemBackup('en', 'err.pkg.localSymlink', {name: 'x.json'}),
    'Local data x.json is a symbolic link; the import was not applied.',
  );
  assert.equal(
    mensagemBackup('pt-BR', 'err.pkg.localUnreadable', {name: 'x.json'}),
    'Dados locais x.json ilegíveis: o arquivo não é JSON. Importação não aplicada.',
  );
  assert.equal(
    mensagemBackup('en', 'err.pkg.localUnreadable', {name: 'x.json'}),
    'Local data x.json is unreadable: the file is not JSON. The import was not applied.',
  );
  assert.equal(
    mensagemBackup('pt-BR', 'err.pkg.sessionOutside', {received: '/tmp/fora.jsonl'}),
    'Sessão importada fora da pasta do pacote: recebido /tmp/fora.jsonl; esperado um arquivo dentro de conversations/.',
  );
  assert.equal(
    mensagemBackup('en', 'err.pkg.sessionOutside', {received: '/tmp/fora.jsonl'}),
    'Imported session outside the package folder: received /tmp/fora.jsonl; expected a file inside conversations/.',
  );
});

/* ---- P1-1 (lado JS): os avisos do restoreConfig do Rust chegam ao resultado ---- */

/** @type {Array<[string, any]>} */
const chamadasFabrica = [];

/** @param {string} comando @param {any} args @returns {Promise<any>} */
async function invokeFabricaRevisor(comando, args) {
  chamadasFabrica.push([comando, args]);
  switch (comando) {
    case 'casca_copia_config_ler': return {destination: '/tmp/pasta-revisor', keep: 10};
    case 'casca_copia_status_ler':
      return {
        available: false, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
        auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: '',
      };
    case 'casca_copia_guardar_destino': return args.alvo;
    case 'casca_copia_preparar':
      return {
        planId: args.planId, snapshotId: args.versaoId,
        snapshotCreated: '2026-01-01T00:00:00.000Z', reason: 'manual',
        bytes: 10, entries: 1, replaced: ['a.txt'], created: [],
        external: ['external/mesa-config.json'], binariesIncluded: true,
        excluded: [], preserved: [], materials: [], materialCourses: [],
        materialsChanges: [], warnings: ['aviso da prévia'],
        relocation: {from: '', to: '/tmp/casca-revisor', files: [], stale: []},
      };
    case 'casca_copia_confirmar_restauracao': return true;
    case 'casca_copia_aplicar':
      return {
        applied: true, planId: args.planId, snapshotId: 'snap-revisor', written: 1,
        backupOfReplaced: '/tmp/pre-revisor', external: [], materials: [],
        materialCourses: [], materialsRemapped: [],
        restoreWarnings: ['Configurações pessoais preservadas: configurações da versão ausentes ou ilegíveis'],
      };
    case 'casca_copia_cancelar': return {cancelled: true, planId: args.planId};
    default: throw new Error(`comando fake inesperado: ${comando}`);
  }
}

test('revisor P1-1: restoreWarnings do Rust (guarda do restoreConfig) voltam junto dos da prévia', async () => {
  const shim = criarBackupShim({
    invoke: invokeFabricaRevisor,
    runtime: '/tmp/casca-revisor',
    idioma: () => 'pt-BR',
    estatisticaSimples: async () => ({tamanho: 0, mtime_ms: 0, eh_arquivo: false}),
    recarregarAposRestaurar: async () => ({courses: []}),
  });
  const previa = await shim.metodos.backupRestorePreview('snap-revisor');
  const aplicado = await shim.metodos.backupRestoreApply(previa.planId, {restoreConfig: true});
  assert.equal(aplicado.applied, true, 'falha da config externa é aviso, não rollback total');
  assert.deepEqual(aplicado.restoreWarnings, [
    'aviso da prévia',
    'Configurações pessoais preservadas: configurações da versão ausentes ou ilegíveis',
  ]);
});

/* ---- P2-3/P2-5 (caminho real do shim-boot e do PARIDADE) ---- */

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR'], platform: 'MacIntel'}, configurable: true});

/** @type {Array<{tipo?: string, titulo?: string, filtro?: string}>} */
const escolhasShimBoot = [];
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-revisor-desk', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_escolher') {
      escolhasShimBoot.push(args);
      if (args.tipo === 'mesa-materia') return {caminho: '/tmp/pacote-revisor.mesa-materia', nativo: true};
      return {caminho: '/tmp/pasta-revisor-desk', nativo: true};
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const deskRevisor = globalThis.window.desk;

test('revisor P2-3: pasta de backup pede tipo que cria pasta nova; filtro da matéria usa o rótulo do locale', async () => {
  escolhasShimBoot.length = 0;
  assert.equal(await deskRevisor.backupPickFolder(), '/tmp/pasta-revisor-desk');
  assert.equal(await deskRevisor.sharePickFile(), '/tmp/pacote-revisor.mesa-materia');
  const pasta = escolhasShimBoot.find((e) => e.titulo === 'Escolher pasta' || e.tipo?.includes('pasta'));
  assert.equal(pasta?.tipo, 'pasta-criar', 'backupPickFolder pede diálogo com criar-pasta-nova (createDirectory fiel)');
  assert.equal(pasta?.campo, 'backup', 'backupPickFolder entrega a pasta ao host com campo backup');
  const materia = escolhasShimBoot.find((e) => e.tipo === 'mesa-materia');
  assert.equal(materia?.filtro, 'Matéria da Summa', 'rótulo do filtro .mesa-materia é o backup.fileFilter do locale');
  assert.equal(materia?.campo, 'pacote', 'sharePickFile entrega o pacote ao host com campo pacote');
});
