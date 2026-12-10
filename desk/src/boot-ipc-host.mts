/* Handlers de boot do main (#719: saíram inline do main.cjs). `init` e
   `get-config` são o contrato de abertura do renderer; `switch-course` e
   `save-config` respondem com o `initialData` da matéria ativa. O registro
   acontece em etapas (`registerEarly`, `registerChatAttach`…) porque o main
   intercala outros hosts entre estes canais — a ordem de registro é a mesma
   de antes da extração, e os payloads não mudam. */
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {normalize,needsSetup} from '../config.cjs';
import {writeConfigPreservingExtras} from '../config-write.cjs';
import type {IpcRegistrar} from './ipc-registrar.mts';
import type {AppendLog} from '../types/host-deps.d.ts';

type DeskLive = import('../main.cjs').DeskLive;

const requireLocal = createRequire(import.meta.url);

export type BootIpcDeps = {
  registrar: IpcRegistrar;
  live: DeskLive;
  testMode: boolean;
  freeId: string;
  deskDir: string;
  message: (key: string, args?: Record<string, unknown>) => string;
  app: any;
  Notification: any;
  nativeImage: any;
  languageHost: () => {t: (key: string, args?: any) => string};
  startBootReady: () => Promise<void>;
  initialData: () => any;
  takeCorruptNotice: () => {file: string; recovered: boolean} | null;
  appendLog: AppendLog;
  withHostNav: (fn: () => Promise<any>) => Promise<any>;
  assertIdle: (reason: string) => Promise<void>;
  persist: (force?: boolean) => void;
  parkBridge: (reason: string) => boolean;
  stopBridge: (reason: string, options?: {keepStarting?: boolean}) => void;
  applyCourse: (id: string) => void;
  applyFreeCourse: () => void;
  conversationData: (options?: {messages?: boolean}) => any;
  captureAvailable: () => boolean;
  windowCaptureAvailable: () => boolean;
  ambitusLinked: () => boolean;
  deskVersionLabel: () => string;
  usesSystemNode: () => boolean;
  dialog: any;
  win: () => any;
  allowedXopp: Set<string>;
  chatPdfHost: {attach: (rawPath: any) => unknown};
  assertNoNav: () => void;
  buildMenu: () => void;
  executables: () => {keepSaved: (next: any, current: any) => any};
  runtime: string;
  configFile: string;
  persistConfig: boolean;
  shell: {openPath: (target: string) => Promise<string>};
};

/**
 * Cria os registradores dos canais inline de boot. Cada método registra um
 * bloco na posição em que o main o registrava, entre os hosts vizinhos.
 * @param deps registrador único, estado vivo e as funções dos hosts de fiação
 * @example const bootIpc = createBootIpcHost({...}); bootIpc.registerEarly(); // init, test-mode, tutor-contract, desk-log, switch-course
 */
export function createBootIpcHost(deps: BootIpcDeps) {
  const {registrar, live} = deps;
  const {mergeCourses, withHiddenCourses} = requireLocal('../courses.cjs');
  const {resolveTutorContract} = requireLocal('../tutor-contract.cjs');
  const {createDeskNotifier} = requireLocal('../desk-notify-host.cjs');
  const {authorizeXopp} = requireLocal('../xopp-authorization.cjs');

  function registerEarly() {
    const deskNotifier = createDeskNotifier({app: deps.app, Notification: deps.Notification, live, TEST_MODE: deps.testMode, nativeImage: deps.nativeImage, t: (key: string, args?: any) => deps.languageHost().t(key, args)});
    registrar.handle('init', async () => {
      await deps.startBootReady();
      const data = deps.initialData();
      const corrupt = deps.takeCorruptNotice();
      if (corrupt?.file) Object.assign(data, {corruptConfigBackup: corrupt.file, ...(corrupt.recovered ? {corruptConfigRecovered: true} : {})});
      return data;
    });
    registrar.handle('test-mode', () => deps.testMode);
    /* Contrato do tutor (#180): a MESMA resolução do prompt, sem caminho absoluto
       na resposta — o painel Contexto mostra só nome, origem e texto. */
    registrar.handle('tutor-contract', () => resolveTutorContract({courseId: live.courseId, course: live.course, vaultPath: live.config.vaultPath, deskDir: deps.deskDir, freeId: deps.freeId}));
    deskNotifier.register(registrar);
    registrar.handle('desk-log', (_e, line) => {deps.appendLog('renderer', typeof line === 'string' ? line : (line && (line.stack || line.message)) || String(line), {level: 'error'});});
    registrar.handle('switch-course', async (_e, id) => deps.withHostNav(async () => {
      if (typeof id !== 'string' || (id !== deps.freeId && !live.courses.some((c: any) => c.id === id))) throw Error(deps.message('err.course.notFound'));
      await deps.assertIdle(deps.message('err.idle.switchCourse'));
      deps.persist(); if (!deps.parkBridge(`troca de matéria para ${id}`)) deps.stopBridge(`troca de matéria para ${id}`); deps.applyCourse(id); deps.persist(); return deps.initialData();/* #641: ponte OpenCode ociosa estaciona pela conversa e volta quente; o resto para como hoje; teto de linhas do arquivo: comentário no fim da linha. */
    }));
  }

  function registerChatAttach() {
    registrar.handle('chat-attach-pdf', async (_e, rawPath) => {
      deps.assertNoNav();
      return deps.chatPdfHost.attach(rawPath);
    });
  }

  function registerConfigReaders() {
    registrar.handle('get-config', async () => {
      await deps.startBootReady();
      return {config: normalize(live.config), visibleCourses: live.courses, ...deps.conversationData({messages: false}), captureAvailable: deps.captureAvailable(), windowCaptureAvailable: deps.windowCaptureAvailable(), ambitusLinked: deps.ambitusLinked(), platform: process.platform, needsSetup: needsSetup(live.config, live.courses), deskVersion: deps.deskVersionLabel(), usesSystemNode: deps.usesSystemNode()};
    });
    registrar.handle('pick-folder', async () => {
      const r = await deps.dialog.showOpenDialog(deps.win(), {properties: ['openDirectory']});
      return r.canceled ? null : r.filePaths[0];
    });
  }

  function registerPickXopp() {
    registrar.handle('pick-xopp', async () => {
      const r = await deps.dialog.showOpenDialog(deps.win(), {filters: [{name: 'Xournal++', extensions: ['xopp']}], properties: ['openFile']});
      if (r.canceled) return null;
      const file = r.filePaths[0];
      authorizeXopp(deps.allowedXopp, file);
      return file;
    });
  }

  function registerSaveConfig() {
    /* #83/#102: Claude Code, Xournal++ e OpenCode mudam só pelo diálogo do main; o `save-config` aceita só isso. */
    registrar.handle('save-config', async (_e, next, options) => deps.withHostNav(async () => {
      await deps.assertIdle(deps.message('err.idle.settings'));
      const saved = normalize(withHiddenCourses(live.courses, live.config.hiddenCourses, deps.executables().keepSaved(normalize(next || {}), live.config), deps.appendLog, live.config.courses));
      if (saved.runtimePath && path.resolve(saved.runtimePath) !== path.resolve(deps.runtime)) {
        throw Error(deps.message('err.runtime.cannotChange'));
      }
      /* Mesmo critério da promoção Livre (`persistConfig || existe`): com
         `LEARNING_DESK_RUNTIME` (teste/portátil) o `config.json` semeado
         naquela pasta É a config da vez — pular a escrita fazia o Salvar
         explícito fechar como sucesso sem nunca tocar o disco, e uma
         falha real (arquivo virar diretório, pasta sem permissão) jamais
         nascia para chegar ao `#settings-error`. Sem arquivo e sem
         persistência, segue sem escrever, como antes. */
      if (deps.persistConfig || fs.existsSync(deps.configFile)) {
        try {
          writeConfigPreservingExtras(deps.configFile, saved);
        } catch (error: any) {
          const code = String(error?.code || error?.name || 'Error');
          deps.appendLog('config', `falha ao salvar configurações: ${code}`);
          /* O código vai para o log, nunca para a tela do aluno. */
          throw Error(deps.message('err.config.writeFailed'));
        }
        deps.appendLog('config', 'configurações salvas');
      }
      live.config = saved;
      live.courses = mergeCourses(live.config, deps.appendLog);
      deps.persist(); deps.stopBridge('configuração salva', {keepStarting: options?.keepStarting === true});/* #576: a criação da primeira matéria preserva a subida do serve em voo */
      if (live.courseId === deps.freeId) deps.applyFreeCourse();
      else if (!live.courses.some((c: any) => c.id === live.courseId)) deps.applyCourse(live.courses[0]?.id || deps.freeId);
      deps.persist(); deps.buildMenu();
      return deps.initialData();
    }));
  }

  function registerOpenXournal() {
    registrar.handle('open-xournal', async () => {
      const target = requireLocal('../components.cjs').xournalTarget(live.config, process.platform);
      if (!target) throw Error(deps.message('err.capture.pathMissing'));
      if (process.platform !== 'linux') return deps.shell.openPath(target);
      try {
        const child = spawn(target, [], {detached: true, stdio: 'ignore'});
        await once(child, 'spawn');
        child.unref();
        return '';
      } catch (error: any) {
        const {describeReceived} = requireLocal('./error-detail.mjs');
        throw Error(deps.message('err.xournal.launchFailed', {received: describeReceived(target), cause: error.code || error.name}));
      }
    });
  }

  return {registerEarly, registerChatAttach, registerConfigReaders, registerPickXopp, registerSaveConfig, registerOpenXournal};
}
