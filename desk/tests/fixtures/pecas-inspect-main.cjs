'use strict';

/* A janela escondida da `ver_peca` fora do app (#229): o `hunt-pecas.mjs` abre
   este main pelo Playwright e chama `global.__inspectPiece(spec)`. Mesma
   prévia do `main.cjs` (runtime, protocolo, guardas e janela sandbox), sem
   motor nem conversa: julga a peça que o tutor deixou, sem gastar token. */

const {app, BrowserWindow, protocol, session} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createActivityRuntime, ACTIVITY_SCHEME} = require('../../activity-runtime.cjs');
const {createActivityPreview} = require('../../activity-preview.cjs');

const DESK = path.resolve(__dirname, '..', '..');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-pecas-inspect-'));
app.setPath('userData', userData);
process.once('exit', () => { try { fs.rmSync(userData, {recursive: true, force: true}); } catch {} });

protocol.registerSchemesAsPrivileged([{
  scheme: ACTIVITY_SCHEME,
  privileges: {standard: true, secure: true, stream: true, supportFetchAPI: false, corsEnabled: false},
}]);

/* Como o `previewSession()` do main: partição em memória, protocolo e guardas. */
function previewSession(activityRuntime) {
  const ses = session.fromPartition('mesa-activity-preview');
  activityRuntime.installProtocol(ses);
  activityRuntime.installSessionGuards(ses, {appRoot: DESK});
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  return ses;
}

app.whenReady().then(() => {
  const activityRuntime = createActivityRuntime({});
  const ses = previewSession(activityRuntime);
  const preview = createActivityPreview({runtime: activityRuntime, createWindow: ({width, height}) => {
    const win = new BrowserWindow({show: false, width, height, useContentSize: true, paintWhenInitiallyHidden: true, skipTaskbar: true, focusable: false,
      webPreferences: {session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false}});
    win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
    win.webContents.on('will-navigate', event => event.preventDefault());
    activityRuntime.attachWindow(win, {watchdog: false});
    return win;
  }});
  global.__inspectPiece = spec => preview.inspectPiece(spec, {capture: true});
});

/* Sem janela visível: o app só sai quando o hunt fecha. */
app.on('window-all-closed', () => {});
