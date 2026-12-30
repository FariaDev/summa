// @ts-check
/* Presets legados dos roteiros B.11 (lote C): f14, f15, f16, f19, follow,
   pend e r2; instante por parâmetro. */
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {MARCADOR_PADRAO} from './nucleo.mjs';
const B11C_SES_ID_FOLLOW_FIEL = 'ses_b11follow01';
const B11C_SES_ID_PORTE = 'ses_local_1';
const B11C_SES_PATH_FOLLOW_PORTE = 'summa-nativo-b3';
const B11C_PREVIEW_FRACAO = 'Como faço fração?';
const B11C_PREVIEW_EQUACOES = 'Treino de equações';
const B11C_BOUNDS_PAR = {x: 69, y: 49, width: 1191, height: 763};

function exigirOpcoesB11C(nomeFuncao, opcoes, campos) {
  if (!opcoes || typeof opcoes !== 'object') {
    throw new Error(`${nomeFuncao}: opções=${JSON.stringify(opcoes)}; esperado objeto com ${campos.join(', ')}`);
  }
  for (const campo of campos) {
    const valor = opcoes[campo];
    const valido = typeof valor === 'string' ? valor !== '' : typeof valor === 'number' && Number.isFinite(valor);
    if (!valido) {
      throw new Error(`${nomeFuncao}: ${campo}=${JSON.stringify(valor)}; esperado texto não vazio ou número finito`);
    }
  }
}

function exigirCriarSessaoB11C(nomeFuncao, criarSessao) {
  if (typeof criarSessao !== 'function') {
    throw new Error(`${nomeFuncao}: criarSessao=${JSON.stringify(typeof criarSessao)}; esperado função que devolva o caminho da sessão nativa`);
  }
}

function gravarRuntimeEstudoB11C({runtime, homeIso, tema, opencodePath, bounds, criarSessao, pack938}) {
  rmSync(runtime, {recursive: true, force: true});
  rmSync(homeIso, {recursive: true, force: true});
  const pastaCurso = path.join(runtime, 'curso-sintetico');
  mkdirSync(path.join(runtime, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  if (pack938) {
    mkdirSync(path.join(runtime, 'geogebra'), {recursive: true});
    cpSync(pack938, path.join(runtime, 'geogebra'), {recursive: true});
  }
  const config = {
    vaultPath: runtime, runtimePath: runtime, opencodePath,
    courses: [{id: 'curso-sintetico', name: 'Cálculo ILucas', path: pastaCurso}],
  };
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const sessao = criarSessao({runtime, courseId: 'curso-sintetico', engine: 'opencode'});
  if (typeof sessao !== 'string' || sessao === '') {
    throw new Error(`preset fiel B.11 lote C: criarSessao devolveu ${JSON.stringify(sessao)}; esperado caminho da sessão`);
  }
  const desk = {
    courseId: 'curso-sintetico', session: sessao,
    courseStates: {'curso-sintetico': {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5,
    bounds,
    releaseNotesSeen: '1.5.3',
    pdfs: [],
  };
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  return {sessao, pastaCurso};
}

/** Estado da captura b11f14 (fiel): runtime com pack offline em `geogebra/`. @param {Record<string, any>} opcoes */
export function presetB11f14Fiel(opcoes) {
  exigirOpcoesB11C('presetB11f14Fiel', opcoes, ['runtime', 'homeIso', 'tema', 'opencodePath', 'pack938']);
  exigirCriarSessaoB11C('presetB11f14Fiel', opcoes.criarSessao);
  return gravarRuntimeEstudoB11C({...opcoes, bounds: {width: 1600, height: 1020}});
}

/** Estado da captura b11f15 (fiel): o mesmo objeto em desk.json e estado.json. @param {Record<string, any>} opcoes */
export function presetB11f15Fiel(opcoes) {
  exigirOpcoesB11C('presetB11f15Fiel', opcoes, ['runtime', 'tema', 'pdfPath']);
  const sementeLeitor = {
    theme: opcoes.tema === 'escuro' ? 'dark' : 'light',
    chatWidth: 390, pdfSplit: 0.5,
    passivityNotice: true,
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    pdfs: [{
      path: opcoes.pdfPath, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false,
      cursoId: 'curso-b1',
    }],
    releaseNotesSeen: '1.5.3',
  };
  mkdirSync(opcoes.runtime, {recursive: true});
  writeFileSync(path.join(opcoes.runtime, 'estado.json'), `${JSON.stringify(sementeLeitor)}\n`);
  writeFileSync(path.join(opcoes.runtime, 'desk.json'), `${JSON.stringify(sementeLeitor)}\n`);
  return sementeLeitor;
}

/** Estado da auditoria b11f16 (fiel): runtime mínimo sem pack. @param {Record<string, any>} opcoes */
export function presetB11f16Fiel(opcoes) {
  exigirOpcoesB11C('presetB11f16Fiel', opcoes, ['runtime', 'homeIso', 'tema', 'opencodePath']);
  exigirCriarSessaoB11C('presetB11f16Fiel', opcoes.criarSessao);
  return gravarRuntimeEstudoB11C({...opcoes, bounds: {width: 1600, height: 1020}});
}

/** Estado da captura b11f19 (fiel): runtime mínimo com bounds completos. @param {Record<string, any>} opcoes */
export function presetB11f19Fiel(opcoes) {
  exigirOpcoesB11C('presetB11f19Fiel', opcoes, ['runtime', 'homeIso', 'tema', 'opencodePath']);
  exigirCriarSessaoB11C('presetB11f19Fiel', opcoes.criarSessao);
  return gravarRuntimeEstudoB11C({...opcoes, bounds: {...B11C_BOUNDS_PAR}});
}

function mensagensHistoricoB11follow(instanteMs, pngBase64) {
  const callId = 'call_b11follow1';
  return [
    {role: 'user', uuid: 'msg_b11follow_u1', timestamp: instanteMs, content: [{type: 'text', text: 'Mostra a página marcada do guia, por favor.'}]},
    {role: 'assistant', uuid: 'msg_b11follow_a1', timestamp: instanteMs + 1000, content: [
      {type: 'text', text: 'Aqui está a página 1 marcada do guia sintético:'},
      {type: 'toolCall', id: callId, name: 'mesa_ler_pdf', arguments: {caminho: 'guia-sintetico.pdf', pagina: 1, marcas: [{x: 0.1, y: 0.2}]}, result: 'página 1'},
    ]},
    {role: 'toolResult', toolCallId: callId, toolName: 'mesa_ler_pdf', timestamp: instanteMs + 2000, content: [{type: 'text', text: 'página 1'}]},
    {role: 'assistant', uuid: `msg_b11follow_a1#marcadas-${callId}`, toolCallId: callId, timestamp: instanteMs + 2000, content: [
      {type: 'image', data: pngBase64, mimeType: 'image/png', source: `mesa-pdf-mark:1:guia-sintetico.pdf#call=${callId}`},
    ]},
  ];
}

function mensagensServidorB11follow(instanteMs, pngBase64) {
  const callId = 'call_b11follow1';
  return [
    {id: 'msg_b11follow_u1', type: 'user', text: 'Mostra a página marcada do guia, por favor.', time: {created: instanteMs}},
    {id: 'msg_b11follow_a1', type: 'assistant', time: {created: instanteMs + 1000}, tokens: {input: 900, output: 120, reasoning: 0, cache: {read: 0, write: 0}}, model: {id: 'gpt-5-mini', providerID: 'opencode'}, content: [
      {type: 'text', text: 'Aqui está a página 1 marcada do guia sintético:'},
      {type: 'tool', id: callId, name: 'mesa_ler_pdf', state: {status: 'completed', input: {caminho: 'guia-sintetico.pdf', pagina: 1, marcas: [{x: 0.1, y: 0.2}]}, content: [{type: 'text', text: 'página 1'}, {type: 'image', data: pngBase64, mimeType: 'image/png', page: 1, file: 'guia-sintetico.pdf'}]}, time: {created: instanteMs + 1000, completed: instanteMs + 2000}},
    ]},
  ];
}

function cartaoNotaB11follow(sessao, instanteMs) {
  return {
    schemaVersion: 1, id: 'card-11111111-2222-4333-8444-555555555555', kind: 'note',
    session: sessao, createdAt: instanteMs + 5000, state: {$: 'NoteStatus.Pending'}, answer: {},
    title: 'Nota sintética da captura', content: 'Resumo sintético para o par visual do cartão Guardar.',
  };
}

/** Semente do fake server do b11follow (fio opencode), sem newline. @param {string} caminho @param {Record<string, any>} opcoes */
export function escreverSementeServidorB11follow(caminho, opcoes) {
  exigirOpcoesB11C('escreverSementeServidorB11follow', opcoes, ['sessaoId', 'instanteMs']);
  if (typeof opcoes.pngBase64 !== 'string') {
    throw new Error(`escreverSementeServidorB11follow: pngBase64=${JSON.stringify(opcoes.pngBase64)}; esperado base64`);
  }
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, JSON.stringify({sessions: {[opcoes.sessaoId]: {messages: mensagensServidorB11follow(opcoes.instanteMs, opcoes.pngBase64)}}}));
}

/** Estado da captura b11follow (fiel). @param {Record<string, any>} opcoes */
export function presetB11followFiel(opcoes) {
  exigirOpcoesB11C('presetB11followFiel', opcoes, ['runtime', 'homeIso', 'tema', 'opencodePath', 'fluxo', 'instanteMs']);
  exigirCriarSessaoB11C('presetB11followFiel', opcoes.criarSessao);
  if (typeof opcoes.pngBase64 !== 'string') {
    throw new Error(`presetB11followFiel: pngBase64=${JSON.stringify(opcoes.pngBase64)}; esperado base64`);
  }
  const {runtime, homeIso, tema, opencodePath, fluxo, instanteMs, pngBase64, criarSessao} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  rmSync(homeIso, {recursive: true, force: true});
  const pastaCurso = path.join(runtime, 'curso-sintetico');
  mkdirSync(path.join(runtime, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: runtime, runtimePath: runtime, opencodePath,
    courses: [{id: 'curso-b1', name: MARCADOR_PADRAO, path: pastaCurso}],
  }, null, 2)}\n`);
  const sessao = criarSessao({runtime, courseId: 'curso-b1', engine: 'opencode'});
  if (typeof sessao !== 'string' || sessao === '') {
    throw new Error(`presetB11followFiel: criarSessao devolveu ${JSON.stringify(sessao)}; esperado caminho da sessão`);
  }
  const valor = JSON.parse(readFileSync(sessao, 'utf8'));
  valor.nativeSessionId = B11C_SES_ID_FOLLOW_FIEL;
  valor.nativeEstablished = true;
  valor.preview = 'Página marcada do guia';
  valor.started = instanteMs;
  if (fluxo === 'historico') valor.messages = mensagensHistoricoB11follow(instanteMs, pngBase64);
  writeFileSync(sessao, `${JSON.stringify(valor, null, 2)}\n`);
  if (fluxo === 'nota') {
    const chave = createHash('sha256').update(sessao).digest('hex').slice(0, 40);
    mkdirSync(path.join(runtime, 'cards'), {recursive: true});
    writeFileSync(path.join(runtime, 'cards', `${chave}.json`), `${JSON.stringify({schemaVersion: 1, session: sessao, cards: [cartaoNotaB11follow(sessao, instanteMs)]}, null, 2)}\n`);
  }
  const desk = {
    courseId: 'curso-b1', session: sessao,
    courseStates: {'curso-b1': {session: sessao, sessions: [{path: sessao, started: instanteMs, preview: 'Página marcada do guia'}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR', chatWidth: 390, pdfSplit: 0.5,
    bounds: {...B11C_BOUNDS_PAR},
    releaseNotesSeen: '1.5.3', pdfs: [],
  };
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  return {sessao, pastaCurso};
}

/** Estado do par b11follow (porte). @param {Record<string, any>} opcoes */
export function presetB11followPorte(opcoes) {
  exigirOpcoesB11C('presetB11followPorte', opcoes, ['base', 'runtime', 'tema', 'opencodePath', 'modo', 'instanteMs']);
  if (typeof opcoes.pngBase64 !== 'string') {
    throw new Error(`presetB11followPorte: pngBase64=${JSON.stringify(opcoes.pngBase64)}; esperado base64`);
  }
  const {base, runtime, tema, opencodePath, modo, instanteMs, pngBase64} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  const pastaCurso = path.join(runtime, 'curso-b1');
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath,
    courses: [{id: 'curso-b1', name: MARCADOR_PADRAO, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
    theme: tema === 'escuro' ? 'dark' : 'light', uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
    bounds: {...B11C_BOUNDS_PAR},
  })}\n`);
  writeFileSync(path.join(runtime, 'estudo', 'tutor-sessoes.json'), `${JSON.stringify({
    counter: 1, current: B11C_SES_ID_PORTE,
    sessions: [{
      id: B11C_SES_ID_PORTE, path: B11C_SES_PATH_FOLLOW_PORTE, label: 'Conversa sintética da captura',
      preview: 'Página marcada do guia', started: instanteMs, engine: 'opencode',
      origin: 'mesa', model: '', instruida: false,
    }],
    selecao: null, resumos: {},
  })}\n`);
  if (modo === 'notapar' || modo === 'notaguard') {
    const chave = createHash('sha256').update(B11C_SES_PATH_FOLLOW_PORTE).digest('hex').slice(0, 40);
    writeFileSync(path.join(runtime, 'estudo', 'cards.json'), `${JSON.stringify({
      sessions: {[chave]: {session: B11C_SES_PATH_FOLLOW_PORTE, cards: [cartaoNotaB11follow(B11C_SES_PATH_FOLLOW_PORTE, instanteMs)]}},
    }, null, 2)}\n`);
  }
  let caminhoSeed = '';
  if (modo === 'histpar') {
    caminhoSeed = path.join(base, 'fake-seed.json');
    escreverSementeServidorB11follow(caminhoSeed, {sessaoId: B11C_SES_ID_PORTE, instanteMs, pngBase64});
  }
  return {runtime, pastaCurso, caminhoSeed};
}

/** Estado do b11pend (fiel), com config no userData quando `dialogo`. @param {Record<string, any>} opcoes */
export function presetB11pendFiel(opcoes) {
  exigirOpcoesB11C('presetB11pendFiel', opcoes, ['runtime', 'homeIso', 'vault', 'base', 'tema', 'opencodePath', 'instanteMs']);
  exigirCriarSessaoB11C('presetB11pendFiel', opcoes.criarSessao);
  if (typeof opcoes.dialogo !== 'boolean') {
    throw new Error(`presetB11pendFiel: dialogo=${JSON.stringify(opcoes.dialogo)}; esperado boolean`);
  }
  const {runtime, homeIso, vault, base, tema, opencodePath, dialogo, criarSessao, instanteMs} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  rmSync(homeIso, {recursive: true, force: true});
  rmSync(vault, {recursive: true, force: true});
  const pastaCurso = path.join(runtime, 'curso-sintetico');
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(runtime, 'config'), {recursive: true});
  mkdirSync(path.join(runtime, 'home'), {recursive: true});
  mkdirSync(path.join(runtime, 'tmp'), {recursive: true});
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  const sessao = criarSessao({runtime, courseId: 'curso-b1', engine: 'opencode'});
  if (typeof sessao !== 'string' || sessao === '') {
    throw new Error(`presetB11pendFiel: criarSessao devolveu ${JSON.stringify(sessao)}; esperado caminho da sessão`);
  }
  const desk = {
    courseId: 'curso-b1', session: sessao,
    courseStates: {'curso-b1': {session: sessao, sessions: [{path: sessao, started: instanteMs, preview: B11C_PREVIEW_FRACAO}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR', chatWidth: 390, pdfSplit: 0.5,
    bounds: {...B11C_BOUNDS_PAR},
    releaseNotesSeen: '1.5.3', pdfs: [],
  };
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  const config = {
    vaultPath: dialogo ? vault : runtime, runtimePath: runtime, opencodePath,
    uiLanguage: 'pt-BR',
    courses: [{id: 'curso-b1', name: MARCADOR_PADRAO, path: pastaCurso}],
  };
  if (dialogo) {
    const dirConfig = path.join(base, 'userdata');
    rmSync(dirConfig, {recursive: true, force: true});
    mkdirSync(dirConfig, {recursive: true});
    writeFileSync(path.join(dirConfig, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  } else {
    writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  }
  return {sessao, pastaCurso};
}

function escreverTutorSessoesDuasB11C(dirEstudo, instanteMs, instante2Ms) {
  mkdirSync(dirEstudo, {recursive: true});
  writeFileSync(path.join(dirEstudo, 'tutor-sessoes.json'), `${JSON.stringify({
    counter: 2, current: B11C_SES_ID_PORTE,
    sessions: [
      {id: 'ses_local_1', path: 'tutor/ses_local_1', label: 'Conversa 1', preview: B11C_PREVIEW_FRACAO, started: instanteMs, engine: 'opencode', origin: 'mesa', model: ''},
      {id: 'ses_local_2', path: 'tutor/ses_local_2', label: 'Conversa 2', preview: B11C_PREVIEW_EQUACOES, started: instante2Ms, engine: 'opencode', origin: 'mesa', model: ''},
    ],
    selecao: null, resumos: {},
  })}\n`);
}

/** Estado do b11pend (porte). @param {Record<string, any>} opcoes */
export function presetB11pendPorte(opcoes) {
  exigirOpcoesB11C('presetB11pendPorte', opcoes, ['runtime', 'tema', 'opencodePath', 'instanteMs', 'instante2Ms']);
  const {runtime, tema, opencodePath, instanteMs, instante2Ms} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  const pastaCurso = path.join(runtime, 'curso-b1');
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath,
    courses: [{id: 'curso-b1', name: MARCADOR_PADRAO, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
    theme: tema === 'escuro' ? 'dark' : 'light',
    chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
    bounds: {...B11C_BOUNDS_PAR},
  })}\n`);
  escreverTutorSessoesDuasB11C(path.join(runtime, 'estudo'), instanteMs, instante2Ms);
  return {runtime, pastaCurso};
}

/** Estado do b11r2 (fiel), duas sessões nativas e o rótulo da biblioteca. @param {Record<string, any>} opcoes */
export function presetB11r2Fiel(opcoes) {
  exigirOpcoesB11C('presetB11r2Fiel', opcoes, ['runtime', 'homeIso', 'tema', 'opencodePath', 'instanteMs', 'instante2Ms']);
  exigirCriarSessaoB11C('presetB11r2Fiel', opcoes.criarSessao);
  const {runtime, homeIso, tema, opencodePath, criarSessao, instanteMs, instante2Ms} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  rmSync(homeIso, {recursive: true, force: true});
  const pastaCurso = path.join(runtime, 'curso-sintetico');
  mkdirSync(path.join(runtime, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  const config = {
    vaultPath: runtime, runtimePath: runtime, opencodePath,
    courses: [{id: 'curso-b1', name: MARCADOR_PADRAO, path: pastaCurso}],
  };
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const s1 = criarSessao({runtime, courseId: 'curso-b1', engine: 'opencode'});
  const s2 = criarSessao({runtime, courseId: 'curso-b1', engine: 'opencode'});
  if (typeof s1 !== 'string' || s1 === '' || typeof s2 !== 'string' || s2 === '') {
    throw new Error(`presetB11r2Fiel: criarSessao devolveu ${JSON.stringify([s1, s2])}; esperado dois caminhos de sessão`);
  }
  const ajustar = (arquivo, preview, started) => {
    const valor = JSON.parse(readFileSync(arquivo, 'utf8'));
    valor.preview = preview;
    valor.started = started;
    writeFileSync(arquivo, `${JSON.stringify(valor, null, 2)}\n`);
  };
  ajustar(s1, B11C_PREVIEW_FRACAO, instanteMs);
  ajustar(s2, B11C_PREVIEW_EQUACOES, instante2Ms);
  const rel2 = path.relative(runtime, s2);
  const chave2 = JSON.stringify(['curso-b1', rel2]);
  const rotulos = {version: 1, items: {[chave2]: {title: 'Equações — treino', topic: 'Equação', favorite: true}}};
  writeFileSync(path.join(runtime, 'chat-library.json'), `${JSON.stringify(rotulos, null, 2)}\n`);
  const desk = {
    courseId: 'curso-b1', session: s1,
    courseStates: {'curso-b1': {session: s1, sessions: [
      {path: s1, started: instanteMs, preview: B11C_PREVIEW_FRACAO},
      {path: s2, started: instante2Ms, preview: B11C_PREVIEW_EQUACOES},
    ]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5,
    bounds: {...B11C_BOUNDS_PAR},
    releaseNotesSeen: '1.5.3',
    pdfs: [],
  };
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  return {s1, s2};
}

/** Estado do b11r2 (porte): duas sessões e o rótulo em chat-library.json. @param {Record<string, any>} opcoes */
export function presetB11r2Porte(opcoes) {
  exigirOpcoesB11C('presetB11r2Porte', opcoes, ['runtime', 'tema', 'opencodePath', 'instanteMs', 'instante2Ms']);
  const {runtime, tema, opencodePath, instanteMs, instante2Ms} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  const estudo = path.join(runtime, 'estudo');
  mkdirSync(estudo, {recursive: true});
  const pastaCurso = path.join(runtime, 'curso-b1');
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath,
    courses: [{id: 'curso-b1', name: MARCADOR_PADRAO, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
    theme: tema === 'escuro' ? 'dark' : 'light',
    chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
    bounds: {...B11C_BOUNDS_PAR},
  })}\n`);
  escreverTutorSessoesDuasB11C(estudo, instanteMs, instante2Ms);
  const chaveRotulo = JSON.stringify(['curso-b1', 'tutor/ses_local_2']);
  writeFileSync(path.join(estudo, 'chat-library.json'), `${JSON.stringify({
    version: 1, items: {[chaveRotulo]: {title: 'Equações — treino', topic: 'Equação', favorite: true}},
  })}\n`);
  return {runtime, pastaCurso};
}

