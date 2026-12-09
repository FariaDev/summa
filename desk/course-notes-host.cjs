// @ts-check
const {listCourseNotes, readCourseNote, updateCourseNote} = require('./src/study-data/course-notes.cjs');

/** Serve somente notas da matéria ativa; nenhum caminho absoluto vem do renderer.
 * @param {{registrar:import('./types/host-deps').IpcRegistrar, shell:typeof import('electron').shell,
 *   app:import('electron').App, current:()=>{courseId:string, root:string, vault:string},
 *   allowSender:(event:import('electron').IpcMainInvokeEvent)=>boolean, t:(key:string)=>string}} deps
 * @example const notes = registerCourseNotesHost(deps); await notes.open(event, request);
 */
function registerCourseNotesHost({registrar, shell, app, current, allowSender, t}) {
  function scope(event, request) {
    const active = current();
    if (!allowSender(event) || !active.root || request?.courseId !== active.courseId) {
      throw Error(t('err.note.badPath'));
    }
    return active;
  }

  function resolve(event, request) {
    const {root, vault} = scope(event, request);
    return readCourseNote(root, request.rel, vault);
  }

  registrar.handle('course-notes-list', (event, request) => listCourseNotes(scope(event, request).root));
  registrar.handle('course-notes-read', (event, request) => {
    const {title, rel, displayPath, content, mtime, revision} = resolve(event, request);
    return {title, rel, displayPath, content, mtime, revision};
  });
  /* Editar no Caderno: só o texto de uma nota que já existe na matéria ativa;
     o caminho continua relativo e validado como na leitura. */
  registrar.handle('course-notes-write', (event, request) => {
    const {root} = scope(event, request);
    return updateCourseNote(root, request?.rel, request?.content, request?.mtime, {revision:request?.revision});
  });
  registrar.handle('course-notes-reveal', (event, request) => {
    shell.showItemInFolder(resolve(event, request).path);
  });
  /* #584: o botão do Caderno só diz "Abrir no Obsidian" quando o protocolo
     responde; sem ele, o host abre no app padrão e o rótulo é "Abrir". */
  registrar.handle('course-notes-obsidian', () => Boolean(app.getApplicationNameForProtocol('obsidian://open')));

  async function open(event, request) {
    const {path} = resolve(event, request);
    const url = `obsidian://open?path=${encodeURIComponent(path)}`;
    if (app.getApplicationNameForProtocol(url)) {
      try { await shell.openExternal(url); return; } catch { /* Obsidian pode ter sido removido. */ }
    }
    if (await shell.openPath(path)) throw Error(t('err.note.openFailed'));
  }
  return {open};
}

module.exports = {registerCourseNotesHost};
