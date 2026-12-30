// @ts-check
/* Presets legados dos roteiros OpenCode (lote E): preservam byte a byte o
   runtime gravado antes da migração. Instante sempre por parâmetro (a sessão
   nativa vem de `criarSessao` do chamador, como nos roteiros legados). */
import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {exigirOpcao} from './nucleo.mjs';
const CURSO_OPENCODE_ROTULOS = 'Curso sintético — rótulos OpenCode 1.5.3';
const CURSO_ID_OPENCODE_ROTULOS = 'curso-rotulos-fiel';

/** Runtime fiel de capturar-fiel-153-opencode-rotulos; devolve o caminho da sessão. @param {Record<string, any>} opcoes */
export function presetOpencodeRotulosFiel(opcoes) {
  exigirOpcao(opcoes && typeof opcoes === 'object', `presetOpencodeRotulosFiel: opções=${JSON.stringify(opcoes)}; esperado objeto com runtime, opencodePath, criarSessao`);
  const {runtime, opencodePath, criarSessao} = opcoes;
  exigirOpcao(typeof runtime === 'string' && runtime !== '', `presetOpencodeRotulosFiel: runtime=${JSON.stringify(runtime)}; esperado caminho não vazio`);
  exigirOpcao(typeof opencodePath === 'string' && opencodePath !== '', `presetOpencodeRotulosFiel: opencodePath=${JSON.stringify(opencodePath)}; esperado caminho não vazio`);
  exigirOpcao(typeof criarSessao === 'function', `presetOpencodeRotulosFiel: criarSessao=${JSON.stringify(criarSessao)}; esperado função que cria a conversa nativa`);
  const pastaCurso = path.join(runtime, 'Estudo (B.1)');
  mkdirSync(pastaCurso, {recursive: true});
  const config = {
    vaultPath: runtime, opencodePath,
    courses: [{
      id: CURSO_ID_OPENCODE_ROTULOS, name: CURSO_OPENCODE_ROTULOS, path: pastaCurso, folder: pastaCurso,
      workspaceId: CURSO_ID_OPENCODE_ROTULOS,
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[CURSO_ID_OPENCODE_ROTULOS]: [{label: 'Formulário & apoio', toggle: 'Formulário'}]}},
  };
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const sessao = criarSessao({runtime, courseId: CURSO_ID_OPENCODE_ROTULOS, engine: 'opencode'});
  exigirOpcao(typeof sessao === 'string' && sessao !== '', `presetOpencodeRotulosFiel: criarSessao devolveu ${JSON.stringify(sessao)}; esperado caminho da conversa nativa`);
  const desk = {
    courseId: CURSO_ID_OPENCODE_ROTULOS, session: sessao,
    courseStates: {[CURSO_ID_OPENCODE_ROTULOS]: {session: sessao, sessions: [{path: sessao}]}},
    theme: 'light', uiLanguage: 'pt-BR', state: {releaseNotesSeen: '1.5.3'}, pdfs: [],
  };
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'estado.json'),
    `${JSON.stringify({theme: 'light', uiLanguage: 'pt-BR', releaseNotesSeen: '1.5.3'}, null, 2)}\n`);
  return sessao;
}
