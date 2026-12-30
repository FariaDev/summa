// @ts-check
/* Corte #6 parcial (Lucas, 18/12): "Versionar no Git" do Backup sai do porte;
   o backup próprio, a prévia e a lista de versões ficam (1:1).
   Prova: o painel vendorizado (`casca-real/src/backup-panel.mjs`) segue
   emitindo os controles de Git e o corte do shim os remove/esconde; status,
   config, backup, recuperar e desk.* não expõem nem acionam Git; `.mesa-git`
   pré-existente em pasta temporária e a config do usuário ficam intactos;
   copiagit.rs e os registros Rust somem. Textos e códigos de Git do backup
   saem das tabelas do porte. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {criarBackupShim} from '../casca-real/backup-shim.mjs';
import {resolverConfigBackup} from '../casca-real/backup-regras.mjs';
import {mensagemBackup, TEXTOS_BACKUP_EN, TEXTOS_BACKUP_PT} from '../casca-real/backup-textos.mjs';
import {buildBackupPanelView, renderBackupPanelView} from '../casca-real/src/backup-panel.mjs';

const RAIZ_TAURI = fileURLToPath(new URL('..', import.meta.url));

const STATUS_FALSO_BASE = {
  available: true, lastBackupAt: '2026-01-01T00:00:00.000Z', lastSnapshotId: 'snap-antigo', lastError: '', lastResult: null,
  auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: 'erro-velho', gitAt: '2026-01-01T00:00:00.000Z',
};

function montarShimCorte() {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const config = {
    destination: '/tmp/destino-corte', keep: 10, auto: false,
    git: true, gitRoot: '/tmp/git-corte', gitRemote: 'git@github.com:exemplo/backup.git',
  };
  const status = {...STATUS_FALSO_BASE, auto: {...STATUS_FALSO_BASE.auto}};
  /** @param {string} comando @param {any} args */
  const invoke = async (comando, args) => {
    chamadas.push([comando, args]);
    switch (comando) {
      case 'casca_copia_config_ler': return {...config};
      case 'casca_copia_config_gravar': {
        for (const chave of Object.keys(config)) delete config[chave];
        Object.assign(config, JSON.parse(args.texto));
        return {...config};
      }
      case 'casca_copia_guardar_destino': return args.alvo;
      case 'casca_copia_status_ler': return {...status, auto: {...status.auto}};
      case 'casca_copia_status_gravar': Object.assign(status, args.patch); return {...status};
      case 'casca_copia_listar':
        return [{snapshotId: 'snap-20260101T000000000Z-abcdef', created: '2026-01-01T00:00:00.000Z', bytes: 120, entries: 3, reason: 'manual', label: '', valid: true}];
      case 'casca_copia_criar':
        return {
          snapshotId: args.versaoId, path: `/tmp/destino-corte/snapshots/${args.versaoId}`,
          created: args.criadoIso, entries: 3, bytes: 120, excluded: 1, skippedBinary: 0, warnings: [], ms: 5,
          manifest: {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 3, bytes: 120}},
        };
      case 'casca_copia_podar': return {removed: []};
      case 'casca_copia_preparar':
        return {
          planId: args.planId, snapshotId: args.versaoId, snapshotCreated: '2026-01-01T00:00:00.000Z', reason: 'manual',
          bytes: 120, entries: 2, replaced: ['a.txt'], created: ['b.txt'], external: [], binariesIncluded: true,
          excluded: [], preserved: [], materials: [], materialCourses: [], materialsChanges: [], warnings: [],
          relocation: {from: '', to: '/tmp/runtime-corte', files: [], stale: []},
        };
      case 'casca_copia_conferir':
        return {okay: true, errors: [], missing: [], divergent: [], extras: [], checked: 3, bytes: 120};
      case 'casca_copia_cancelar': return {cancelled: true, planId: args.planId};
      case 'casca_copia_recuperar': return [];
      case 'casca_copia_atividade': return 0;
      case 'casca_abrir_pasta': return '';
      case 'casca_stat_simples': return {tamanho: 0, mtime_ms: 0, eh_arquivo: false};
      default: throw new Error(`comando inesperado no shim do corte: ${comando}`);
    }
  };
  const shim = criarBackupShim({
    invoke,
    runtime: '/tmp/runtime-corte',
    escolherPasta: async () => '/tmp/pasta-escolhida-corte',
    idioma: () => 'pt-BR',
    cursoAtivoId: () => null,
    cursos: () => [],
    estatisticaSimples: async () => ({tamanho: 0, mtime_ms: 0, eh_arquivo: false}),
  });
  return {shim, chamadas, config, status};
}

test('corte git backup: painel vendorizado emite Git e o corte do shim cobre todos os controles', async () => {
  const view = buildBackupPanelView({
    section: 'backup',
    status: {available: true, destination: '/tmp/destino'},
    config: {git: true, gitRoot: '/tmp/git', gitRemote: 'git@github.com:exemplo/backup.git'},
  });
  const html = renderBackupPanelView(view).sections;
  for (const marca of ['id="mesa-bkp-git"', 'data-bkp-git-fields', 'data-bkp-act="pasta-git"', 'data-bkp-act="git-push"']) {
    assert.ok(html.includes(marca), `marca de Git segue no HTML do painel vendorizado: ${marca}`);
  }
  const modulo = await import('../casca-real/corte-git-backup.mjs');
  for (const seletor of ['#mesa-bkp-git', '[data-bkp-git-fields]', '[data-bkp-act="pasta-git"]', '[data-bkp-act="git-push"]']) {
    assert.ok(modulo.SELETORES_CONTROLES_GIT_BACKUP.includes(seletor), `seletor do corte cobre: ${seletor}`);
    assert.ok(modulo.CSS_CORTE_GIT_BACKUP.includes(seletor), `regra CSS do corte cobre: ${seletor}`);
  }
  const shim = fs.readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'shim-boot.mjs'), 'utf8');
  const casca = fs.readFileSync(path.join(RAIZ_TAURI, 'casca.html'), 'utf8');
  assert.ok(shim.includes("import {instalarCorteGitBackup} from './corte-git-backup.mjs';"), 'shim importa o módulo do corte');
  assert.ok(shim.includes('instalarCorteGitBackup('), 'boot instala o corte do painel');
  assert.ok(casca.includes('shim-corte-git-backup'), 'casca.html regenerada carrega o corte');
});

test('corte git backup: o corte remove os controles do DOM e os poda de novo a cada repintura', async () => {
  class NoFalso {
    /** @param {{tag?: string, attrs?: Record<string, string>}} [opcoes] */
    constructor({tag = 'div', attrs = {}} = {}) {
      this.tagName = tag.toUpperCase();
      this.attrs = {...attrs};
      this.children = [];
      this.parent = null;
      this.texto = '';
    }
    get id() { return this.attrs.id || ''; }
    set id(valor) { this.attrs.id = valor; }
    get textContent() { return this.texto; }
    set textContent(valor) { this.texto = valor; }
    /** @param {NoFalso} filho */
    appendChild(filho) {
      if (filho.parent) filho.remove();
      filho.parent = this;
      this.children.push(filho);
      return filho;
    }
    /** @param {NoFalso} filho */
    removeChild(filho) {
      const i = this.children.indexOf(filho);
      if (i >= 0) this.children.splice(i, 1);
      filho.parent = null;
    }
    /** @param {string} seletor */
    matches(seletor) {
      if (seletor === 'label') return this.tagName === 'LABEL';
      if (seletor.startsWith('#')) return this.attrs.id === seletor.slice(1);
      const attr = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(seletor);
      if (attr) {
        if (!Object.prototype.hasOwnProperty.call(this.attrs, attr[1])) return false;
        return attr[2] === undefined || this.attrs[attr[1]] === attr[2];
      }
      return this.tagName === seletor.toUpperCase();
    }
    /** @param {string} seletor */
    closest(seletor) {
      let atual = /** @type {NoFalso | null} */ (this);
      while (atual) {
        if (atual.matches(seletor)) return atual;
        atual = atual.parent;
      }
      return null;
    }
    /** @param {string} seletor */
    querySelectorAll(seletor) {
      /** @type {NoFalso[]} */
      const achados = [];
      const visitar = (/** @type {NoFalso} */ no) => {
        for (const filho of no.children) {
          if (filho.matches(seletor)) achados.push(filho);
          visitar(filho);
        }
      };
      visitar(this);
      return achados;
    }
    remove() {
      if (this.parent) this.parent.removeChild(this);
    }
  }
  const labelGit = new NoFalso({tag: 'label', attrs: {class: 'set-check mesa-bkp-toggle', title: 'destino separado do repositório do app'}});
  labelGit.appendChild(new NoFalso({tag: 'input', attrs: {type: 'checkbox', id: 'mesa-bkp-git'}}));
  const camposGit = new NoFalso({tag: 'div', attrs: {class: 'mesa-bkp-field', 'data-bkp-git-fields': ''}});
  camposGit.appendChild(new NoFalso({tag: 'input', attrs: {type: 'text', id: 'mesa-bkp-gitroot'}}));
  camposGit.appendChild(new NoFalso({tag: 'button', attrs: {'data-bkp-act': 'pasta-git'}}));
  camposGit.appendChild(new NoFalso({tag: 'input', attrs: {type: 'text', id: 'mesa-bkp-gitremote'}}));
  camposGit.appendChild(new NoFalso({tag: 'button', attrs: {'data-bkp-act': 'git-push'}}));
  const dialogo = new NoFalso({tag: 'dialog', attrs: {id: 'mesa-backup-panel'}});
  const dest = new NoFalso({tag: 'input', attrs: {id: 'mesa-bkp-dest'}});
  const pasta = new NoFalso({tag: 'button', attrs: {'data-bkp-act': 'pasta'}});
  const rodar = new NoFalso({tag: 'button', attrs: {'data-bkp-act': 'rodar'}});
  dialogo.appendChild(labelGit);
  dialogo.appendChild(camposGit);
  dialogo.appendChild(dest);
  dialogo.appendChild(pasta);
  dialogo.appendChild(rodar);
  const corpo = new NoFalso({tag: 'body'});
  corpo.appendChild(dialogo);
  const cabeca = new NoFalso({tag: 'head'});
  const documento = {
    head: cabeca,
    body: corpo,
    /** @param {string} tag */
    createElement: (tag) => new NoFalso({tag}),
    /** @param {string} id */
    getElementById: (id) => {
      const buscar = (/** @type {NoFalso} */ no) => {
        for (const filho of no.children) {
          if (filho.attrs.id === id) return filho;
          const achado = buscar(filho);
          if (achado) return achado;
        }
        return null;
      };
      return buscar(cabeca) || buscar(corpo);
    },
  };
  /** @type {any} */
  let observador = null;
  const MOAnterior = globalThis.MutationObserver;
  class ObservadorFalso {
    /** @param {() => void} cb @param {{childList?: boolean, subtree?: boolean}} [opcoes] */
    constructor(cb, opcoes) { this.cb = cb; this.alvo = null; this.opcoes = opcoes || {}; observador = this; }
    /** @param {any} alvo @param {{childList?: boolean, subtree?: boolean}} opcoes */
    observe(alvo, opcoes) { this.alvo = alvo; this.opcoes = opcoes; }
    desconectar() {}
  }
  /** @type {any} */ (globalThis).MutationObserver = ObservadorFalso;
  try {
    const modulo = await import('../casca-real/corte-git-backup.mjs');
    assert.equal(modulo.instalarCorteGitBackup(documento), true, 'instala o corte');
    const estilo = documento.getElementById('shim-corte-git-backup');
    assert.ok(estilo && estilo.textContent.includes('#mesa-bkp-git') && estilo.textContent.includes('[data-bkp-git-fields]'), 'CSS do corte injetado');
    assert.equal(corpo.querySelectorAll('#mesa-bkp-git').length, 0, 'checkbox "Versionar no Git" fora do DOM');
    assert.equal(corpo.querySelectorAll('label').length, 0, 'rótulo "Versionar no Git" fora do DOM');
    assert.equal(corpo.querySelectorAll('[data-bkp-git-fields]').length, 0, 'campos de Git fora do DOM');
    assert.equal(corpo.querySelectorAll('[data-bkp-act="pasta-git"]').length, 0, 'botão de pasta do Git fora do DOM');
    assert.equal(corpo.querySelectorAll('[data-bkp-act="git-push"]').length, 0, 'botão Enviar agora fora do DOM');
    assert.equal(corpo.querySelectorAll('#mesa-bkp-dest').length, 1, 'campo do destino do backup segue');
    assert.equal(corpo.querySelectorAll('[data-bkp-act="pasta"]').length, 1, 'botão de pasta do backup segue');
    assert.equal(corpo.querySelectorAll('[data-bkp-act="rodar"]').length, 1, 'botão Criar backup agora segue');
    assert.ok(observador && observador.alvo === corpo && observador.opcoes.subtree === true && observador.opcoes.childList === true, 'observador vigia repinturas do painel');
    assert.equal(modulo.instalarCorteGitBackup(documento), false, 'segunda instalação é no-op');
    assert.equal(cabeca.querySelectorAll('style').length, 1, 'só um bloco de CSS do corte');

    const labelNovo = new NoFalso({tag: 'label', attrs: {class: 'set-check mesa-bkp-toggle'}});
    labelNovo.appendChild(new NoFalso({tag: 'input', attrs: {type: 'checkbox', id: 'mesa-bkp-git'}}));
    const camposNovos = new NoFalso({tag: 'div', attrs: {'data-bkp-git-fields': ''}});
    camposNovos.appendChild(new NoFalso({tag: 'button', attrs: {'data-bkp-act': 'git-push'}}));
    dialogo.appendChild(labelNovo);
    dialogo.appendChild(camposNovos);
    observador.cb();
    assert.equal(corpo.querySelectorAll('#mesa-bkp-git').length, 0, 'repintura do painel é podada de novo');
    assert.equal(corpo.querySelectorAll('[data-bkp-git-fields]').length, 0, 'campos de Git da repintura somem');
    assert.equal(corpo.querySelectorAll('[data-bkp-act="rodar"]').length, 1, 'controles do backup seguem após a poda');
  } finally {
    if (MOAnterior === undefined) delete (/** @type {any} */ (globalThis).MutationObserver);
    else (/** @type {any} */ (globalThis).MutationObserver = MOAnterior);
  }
});

test('corte git backup: status/config/run/recuperar não expõem nem acionam Git; backup+lista+prévia seguem', async () => {
  const {shim, chamadas, config} = montarShimCorte();
  assert.equal(shim.metodos.backupGitPush, undefined, 'backupGitPush saiu da fábrica');
  assert.ok(!('backupGitPush' in shim.metodos), 'fábrica não expõe backupGitPush');
  assert.equal(Object.keys(shim.metodos).length, 15, 'os 15 métodos de backup/share restantes seguem');
  for (const nome of [
    'backupStatus', 'backupList', 'backupPickFolder', 'backupConfig', 'backupRun',
    'backupVerify', 'backupRestorePreview', 'backupRestoreApply', 'backupRestoreCancel',
    'backupActiveCourse', 'sharePickFile', 'shareExportCourse', 'shareImportPreview',
    'shareImportCourse', 'backupOpenFolder',
  ]) {
    assert.equal(typeof shim.metodos[nome], 'function', `${nome} segue real`);
  }

  const antes = await shim.metodos.backupStatus();
  assert.equal(antes.available, true);
  assert.ok(!('git' in antes) && !('gitError' in antes) && !('gitAt' in antes), 'status sem campos de Git');
  for (const chave of ['git', 'gitRoot', 'gitRemote']) assert.ok(!(chave in antes.settings), `settings sem ${chave}`);
  assert.equal(antes.settings.keep, 10);
  assert.equal(antes.versions.length, 1, 'lista de versões segue no status');
  assert.equal(antes.last.id, 'snap-20260101T000000000Z-abcdef');

  await shim.metodos.backupConfig({git: true, gitRoot: '/tmp/git-corte', gitRemote: 'https://user:token@github.com/u/r.git'});
  assert.equal(config.git, true, 'config existente do usuário preservada (Git não é desligado no disco)');
  assert.equal(config.gitRoot, '/tmp/git-corte', 'gitRoot existente preservado');
  assert.equal(config.gitRemote, 'git@github.com:exemplo/backup.git', 'gitRemote existente preservado');
  assert.ok(!chamadas.some(([c]) => c === 'casca_copia_guardar_git'), 'backupConfig ignora gitRoot do patch');

  await shim.metodos.backupConfig({destination: '/tmp/destino-corte', keep: 3, auto: true, git: false, gitRoot: '', gitRemote: ''});
  assert.equal(config.keep, 3, 'ajustes normais gravados');
  assert.equal(config.auto, true, 'automático gravado');
  assert.equal(config.destination, '/tmp/destino-corte');
  assert.equal(config.git, true, 'git do usuário intacto no arquivo');
  assert.equal(config.gitRoot, '/tmp/git-corte', 'gitRoot intacto no arquivo');
  assert.equal(config.gitRemote, 'git@github.com:exemplo/backup.git', 'gitRemote intacto no arquivo');

  const criado = await shim.metodos.backupRun({label: 'sem git'});
  assert.match(criado.snapshotId, /^snap-\d{8}T\d{6}\d{3}Z-[0-9a-f]{6}$/);
  assert.ok(!('git' in criado), 'resultado do backup sem campo git');
  assert.deepEqual(criado.pruned, []);
  assert.ok(chamadas.some(([c]) => c === 'casca_copia_criar'), 'cópia criada no Rust');
  assert.ok(chamadas.some(([c]) => c === 'casca_copia_podar'), 'poda executada');
  assert.equal(config.git, true, 'rodar backup não altera a config do usuário');

  const verificado = await shim.metodos.backupVerify('snap-20260101T000000000Z-abcdef');
  assert.equal(verificado.ok, true, 'verificar segue funcionando');
  assert.equal(verificado.snapshotId, 'snap-20260101T000000000Z-abcdef');
  const lista = await shim.metodos.backupList();
  assert.equal(lista.length, 1, 'lista de versões segue funcionando');
  const previa = await shim.metodos.backupRestorePreview('snap-20260101T000000000Z-abcdef');
  assert.equal(previa.snapshotId, 'snap-20260101T000000000Z-abcdef');
  assert.equal(typeof previa.planId, 'string', 'prévia de restauração segue funcionando');
  assert.deepEqual(previa.replaced, ['a.txt']);
  const cancelamento = await shim.metodos.backupRestoreCancel(previa.planId);
  assert.equal(cancelamento.cancelled, true);
  assert.deepEqual(await shim.recuperar(), [], 'recuperar segue funcionando');

  const comandosGit = chamadas.filter(([c]) => c.startsWith('casca_git_') || c === 'casca_copia_guardar_git');
  assert.deepEqual(comandosGit, [], 'nenhum comando de Git do backup é acionado');
});

test('corte git backup: config e textos de Git saíram das tabelas do porte', () => {
  const ajustes = resolverConfigBackup(
    {destination: '/tmp/d', auto: true, keep: 4, git: true, gitRoot: '/tmp/g', gitRemote: 'https://user:token@github.com/u/r.git'},
    {env: {MESA_BACKUP_GIT_REMOTE: 'git@host:u/r.git'}},
  );
  assert.deepEqual(Object.keys(ajustes).sort(), ['auto', 'binaries', 'destination', 'external', 'idleMinutes', 'intervalHours', 'keep']);
  assert.ok(!('git' in ajustes) && !('gitRoot' in ajustes) && !('gitRemote' in ajustes), 'resolverConfigBackup sem campos de Git');
  for (const chave of [
    'err.git.untrusted', 'err.git.inApp', 'err.git.bundleFailed', 'err.git.hasRepo', 'err.git.inRuntime',
    'err.git.initFailed', 'err.git.notEmpty', 'err.git.notFound', 'err.git.prepareFailed', 'err.git.sameAsVersions', 'err.git.versionsNotChild',
    'err.backup.gitInApp', 'err.backup.gitInRuntime', 'err.backup.gitInVersions', 'err.backup.gitSameAsVersions',
    'err.backup.configGit', 'err.backup.configBeforePush', 'err.backup.pickRepoFolder', 'err.backup.versionsNotChild',
  ]) {
    assert.ok(!(chave in TEXTOS_BACKUP_PT), `pt sem ${chave}`);
    assert.ok(!(chave in TEXTOS_BACKUP_EN), `en sem ${chave}`);
    assert.equal(mensagemBackup('pt-BR', chave), chave, `pt não traduz ${chave}`);
    assert.equal(mensagemBackup('en', chave), chave, `en não traduz ${chave}`);
  }
  assert.equal(mensagemBackup('pt-BR', 'err.backup.folderMissing', {dir: '/x'}), 'Pasta não encontrada: /x', 'textos do backup preservados');
  assert.equal(mensagemBackup('en', 'backup.restoreNative.title'), 'Restore this backup?', 'textos do backup preservados em inglês');
});

test('corte git backup: .mesa-git pré-existente em pasta temporária e dados do usuário ficam intactos', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-corte-git-backup-'));
  try {
    const runtime = path.join(raiz, 'runtime');
    const destino = path.join(raiz, 'backup');
    const gitDestino = path.join(raiz, 'git-destino');
    const mesaGit = path.join(gitDestino, '.mesa-git');
    fs.mkdirSync(runtime, {recursive: true});
    fs.mkdirSync(path.join(mesaGit, 'hooks'), {recursive: true});
    fs.mkdirSync(destino, {recursive: true});
    for (const [rel, conteudo] of Object.entries({
      'HEAD': 'ref: refs/heads/main\n',
      'config': '[core]\n\trepositoryformatversion = 0\n\tbare = false\n',
      'hooks/amostra.txt': 'gancho sintetico\n',
    })) fs.writeFileSync(path.join(mesaGit, rel), conteudo);
    fs.writeFileSync(path.join(gitDestino, 'ledger.json'), '{"version":1,"commits":[]}\n');
    const configFile = path.join(runtime, 'mesa-backup.json');
    fs.writeFileSync(configFile, `${JSON.stringify({
      destination: destino, keep: 5, auto: false,
      git: true, gitRoot: gitDestino, gitRemote: 'git@github.com:exemplo/backup.git',
    }, null, 2)}\n`);
    /** @param {string} dir */
    const retrato = (dir) => {
      /** @type {Record<string, string>} */
      const saida = {};
      const visitar = (/** @type {string} */ atual, /** @type {string} */ rel = '') => {
        for (const e of fs.readdirSync(atual, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) visitar(path.join(atual, e.name), r);
          else saida[r] = fs.readFileSync(path.join(atual, e.name), 'utf8');
        }
      };
      visitar(dir);
      return saida;
    };
    const antesMesaGit = retrato(mesaGit);
    const antesLedgerGit = fs.readFileSync(path.join(gitDestino, 'ledger.json'), 'utf8');
    /** @type {Array<[string, any]>} */
    const chamadas = [];
    /** @param {string} comando @param {any} args */
    const invoke = async (comando, args) => {
      chamadas.push([comando, args]);
      switch (comando) {
        case 'casca_copia_config_ler': return JSON.parse(fs.readFileSync(configFile, 'utf8'));
        case 'casca_copia_config_gravar': {
          fs.writeFileSync(configFile, `${JSON.stringify(JSON.parse(args.texto), null, 2)}\n`);
          return JSON.parse(fs.readFileSync(configFile, 'utf8'));
        }
        case 'casca_copia_guardar_destino': return args.alvo;
        case 'casca_copia_status_ler': {
          const ledger = path.join(destino, 'ledger.json');
          if (!fs.existsSync(ledger)) {
            return {available: false, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null, auto: {attemptedAt: '', snapshotId: '', error: ''}};
          }
          return JSON.parse(fs.readFileSync(ledger, 'utf8'));
        }
        case 'casca_copia_status_gravar': {
          const ledger = path.join(destino, 'ledger.json');
          const base = fs.existsSync(ledger) ? JSON.parse(fs.readFileSync(ledger, 'utf8')) : {};
          const proximo = {...base, ...args.patch};
          fs.writeFileSync(ledger, `${JSON.stringify(proximo, null, 2)}\n`);
          return proximo;
        }
        case 'casca_copia_listar': {
          const snaps = path.join(destino, 'snapshots');
          if (!fs.existsSync(snaps)) return [];
          return fs.readdirSync(snaps).sort().map((id) => ({snapshotId: id, created: '2026-01-01T00:00:00.000Z', bytes: 1, entries: 1, reason: 'manual', label: '', valid: true}));
        }
        case 'casca_copia_criar': {
          const pastaVersao = path.join(destino, 'snapshots', args.versaoId);
          fs.mkdirSync(pastaVersao, {recursive: true});
          const manifesto = {id: args.versaoId, format: 1, reason: args.motivo, label: args.rotulo, counts: {entries: 1, bytes: 1}};
          fs.writeFileSync(path.join(pastaVersao, 'manifest.json'), JSON.stringify(manifesto));
          return {
            snapshotId: args.versaoId, path: pastaVersao, created: args.criadoIso, entries: 1, bytes: 1,
            excluded: 0, skippedBinary: 0, warnings: [], ms: 1, manifest: manifesto,
          };
        }
        case 'casca_copia_podar': return {removed: []};
        case 'casca_copia_preparar': {
          const snap = path.join(destino, 'snapshots', args.versaoId);
          if (!fs.existsSync(snap)) throw new Error(`versão não encontrada: ${args.versaoId}`);
          return {
            planId: args.planId, snapshotId: args.versaoId, snapshotCreated: '2026-01-01T00:00:00.000Z', reason: 'manual',
            bytes: 1, entries: 1, replaced: [], created: ['x'], external: [], binariesIncluded: true, excluded: [], preserved: [],
            materials: [], materialCourses: [], materialsChanges: [], warnings: [], relocation: {from: '', to: destino, files: [], stale: []},
          };
        }
        case 'casca_copia_cancelar': return {cancelled: true, planId: args.planId};
        case 'casca_copia_recuperar': return [];
        case 'casca_copia_atividade': return 0;
        default: throw new Error(`comando inesperado na pasta temporária: ${comando}`);
      }
    };
    const shim = criarBackupShim({
      invoke,
      runtime,
      idioma: () => 'pt-BR',
      cursoAtivoId: () => 'curso-corte',
      cursos: () => [{id: 'curso-corte', name: 'Curso Corte', path: path.join(raiz, 'materiais')}],
      estatisticaSimples: async () => ({tamanho: 0, mtime_ms: 0, eh_arquivo: false}),
    });
    const status = await shim.metodos.backupStatus();
    assert.ok(!('git' in status) && !('gitError' in status) && !('gitAt' in status), 'status real sem Git');
    const criado = await shim.metodos.backupRun({label: 'sintetico'});
    const versoes = await shim.metodos.backupList();
    assert.equal(versoes.length, 1, 'versão criada aparece na lista');
    assert.equal(versoes[0].snapshotId, criado.snapshotId);
    const previa = await shim.metodos.backupRestorePreview(versoes[0].snapshotId);
    assert.equal(previa.snapshotId, versoes[0].snapshotId, 'prévia da versão segue funcionando');
    await shim.metodos.backupRestoreCancel(previa.planId);
    await shim.metodos.backupConfig({destination: destino, keep: 9, auto: false, git: false, gitRoot: '', gitRemote: ''});
    assert.deepEqual(await shim.recuperar(), []);
    assert.ok(!chamadas.some(([c]) => c.startsWith('casca_git_') || c === 'casca_copia_guardar_git'), 'nenhum comando de Git do backup é chamado');
    assert.deepEqual(retrato(mesaGit), antesMesaGit, '.mesa-git pré-existente permanece byte a byte');
    assert.equal(fs.readFileSync(path.join(gitDestino, 'ledger.json'), 'utf8'), antesLedgerGit, 'ledger do destino Git intacto');
    const configDepois = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    assert.equal(configDepois.keep, 9, 'ajuste normal gravado');
    assert.equal(configDepois.git, true, 'chave git do usuário preservada');
    assert.equal(configDepois.gitRoot, gitDestino, 'gitRoot do usuário preservado');
    assert.equal(configDepois.gitRemote, 'git@github.com:exemplo/backup.git', 'gitRemote do usuário preservado');
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});

test('corte git backup: copiagit e registros Rust saíram; nenhum código do porte chama casca_git_*', () => {
  assert.equal(fs.existsSync(path.join(RAIZ_TAURI, 'src-tauri', 'src', 'copiagit.rs')), false, 'copiagit.rs removido');
  const lib = fs.readFileSync(path.join(RAIZ_TAURI, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  assert.ok(!lib.includes('copiagit'), 'lib.rs sem mod/registro copiagit');
  assert.ok(!/casca_git_/.test(lib), 'lib.rs sem comandos casca_git_*');
  assert.ok(!lib.includes('casca_copia_guardar_git'), 'lib.rs sem casca_copia_guardar_git');
  const copia = fs.readFileSync(path.join(RAIZ_TAURI, 'src-tauri', 'src', 'copia.rs'), 'utf8');
  assert.ok(!copia.includes('casca_copia_guardar_git'), 'copia.rs sem casca_copia_guardar_git');
  assert.ok(!copia.includes('parece_repo_app'), 'copia.rs sem guarda de repositório Git');
  assert.ok(!copia.includes('gitError') && !copia.includes('gitAt'), 'status do backup no Rust sem campos de Git');
  const shim = fs.readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'shim-boot.mjs'), 'utf8');
  assert.ok(!shim.includes("'backupGitPush'"), 'shim-boot sem backupGitPush');
  const casca = fs.readFileSync(path.join(RAIZ_TAURI, 'casca.html'), 'utf8');
  assert.ok(!/casca_git_/.test(casca), 'casca.html sem comandos Git do backup');
  assert.ok(!casca.includes('backupGitPush'), 'casca.html sem backupGitPush');
  const cascaReal = path.join(RAIZ_TAURI, 'casca-real');
  for (const entrada of fs.readdirSync(cascaReal, {withFileTypes: true})) {
    if (!entrada.isFile() || !/\.(mjs|js|cjs)$/.test(entrada.name)) continue;
    const texto = fs.readFileSync(path.join(cascaReal, entrada.name), 'utf8');
    assert.ok(!/casca_git_|backupGitPush|err\.git\.|err\.backup\.git/.test(texto), `${entrada.name} sem resíduo de Git do backup`);
  }
  const rustDir = path.join(RAIZ_TAURI, 'src-tauri', 'src');
  for (const entrada of fs.readdirSync(rustDir, {withFileTypes: true})) {
    if (!entrada.isFile() || !entrada.name.endsWith('.rs')) continue;
    const texto = fs.readFileSync(path.join(rustDir, entrada.name), 'utf8');
    assert.ok(!/casca_git_|copiagit|\.mesa-git/.test(texto), `${entrada.name} sem resíduo de Git do backup`);
  }
});
