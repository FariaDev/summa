// @ts-check
/* Bancada dos modelos do Tear: a Mesa inteira (`shim-boot.mjs`) em memória.
   Cada janela é uma avaliação nova do shim, com os globais dela, sobre um disco
   e um servidor do tutor falsos. O relógio, os ids e o sorteio são virtuais: a
   mesma sequência de passos dá sempre o mesmo resultado. "Fechar" uma janela em
   qualquer ponto é cortar o `invoke` dela: o que não chegou ao disco se perde,
   como no app morto. Material todo inventado; nada fala com rede ou disco. */
import crypto from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';
import {criarLivreFalso} from './apoio-livre-falso.mjs';

/* `MESA_CASCA` aponta outra cópia da casca: serve para provar que um teste novo
   falha no código de antes do conserto. */
const CASCA = path.resolve(process.env.MESA_CASCA || path.join(path.dirname(fileURLToPath(import.meta.url)), '../casca-real'));
export const LIVRE = 'mesa-free';
export const CURSOS = [
  {id: 'calculo', name: 'Cálculo', path: '/iso/cursos/calculo'},
  {id: 'fisica', name: 'Física', path: '/iso/cursos/fisica'},
];
const INICIO = Date.UTC(2026, 2, 2, 12);

/** O shim num script clássico, como em `casca.html`. */
async function empacotarShim() {
  const pacote = await rolldown({input: path.join(CASCA, 'shim-boot.mjs'), platform: 'browser', treeshake: false, logLevel: 'silent'});
  const {output} = await pacote.generate({format: 'iife', name: 'casca', codeSplitting: false});
  await pacote.close();
  /* `document` nasce ausente e o teste pode pô-lo depois do boot (`porDocumento`):
     com ele desde o começo, o shim tentaria montar a tela inteira. */
  const codigo = output[0].code.replace(/\bimport\(/g, '__importar(');
  const soltar = 'async function soltarLateralPorte()';
  if (!codigo.includes(soltar)) throw Error('a bancada não achou soltarLateralPorte no shim');
  /* Soltar e trazer de volta nascem de cliques, e aqui não há botões. */
  return `__porDocumento((novo) => { document = novo; });\n${codigo.replace(soltar, `__porLateral({soltar: () => soltarLateralPorte(),
    voltar: () => (typeof pedirPeloClique === 'function' ? pedirPeloClique : pedirAPrincipal)('voltar')});\n${soltar}`)}`;
}
const GLOBAIS = ['window', 'globalThis', 'document', 'navigator', 'location', 'crypto', 'Date', 'console', 'setTimeout',
  'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'requestAnimationFrame', 'Event', 'CustomEvent', '__importar', '__porDocumento', '__porLateral'];
const avaliar = new Function(...GLOBAIS, await empacotarShim());

/** Deixa rodar tudo que já pode rodar, sem andar o relógio. */
const assentar = async () => { for (let i = 0; i < 3; i += 1) await new Promise((r) => setImmediate(r)); };

/** Relógio próprio: os temporizadores só disparam em `andar`. */
function criarRelogio() {
  let agora = INICIO;
  let serie = 0;
  /** @type {Map<number, {quando: number, fn: () => void, cada: number, dono: any}>} */
  const fila = new Map();
  const marcar = (/** @type {any} */ dono, /** @type {any} */ fn, /** @type {any} */ ms, /** @type {any[]} */ args, /** @type {boolean} */ repete) => {
    const espera = Math.max(1, Number(ms) || 0);
    serie += 1;
    fila.set(serie, {quando: agora + espera, fn: () => fn(...args), cada: repete ? espera : 0, dono});
    return serie;
  };
  class DataVirtual extends Date {
    constructor(/** @type {any[]} */ ...args) { if (args.length) super(.../** @type {[any]} */ (args)); else super(agora); }
    static now() { return agora; }
  }
  return {
    DataVirtual, agora: () => agora, marcar,
    desmarcar: (/** @type {any} */ id) => { fila.delete(Number(id)); },
    esquecer: (/** @type {any} */ dono) => { for (const [id, item] of fila) if (item.dono === dono) fila.delete(id); },
    /** @param {number} ms */
    async andar(ms) {
      const fim = agora + ms;
      await assentar();
      for (;;) {
        const vez = [...fila].filter(([, item]) => item.quando <= fim).sort((a, b) => a[1].quando - b[1].quando || a[0] - b[0])[0];
        if (!vez) break;
        const [id, item] = vez;
        agora = Math.max(agora, item.quando);
        if (item.cada) item.quando = agora + item.cada; else fila.delete(id);
        item.fn();
        await assentar();
      }
      agora = fim;
    },
  };
}

/**
 * O servidor do OpenCode, dirigido passo a passo. As formas dos pedidos e dos
 * quadros são as do `testes-fakes/fake-opencode.mjs`.
 */
function criarTutorFalso(/** @type {{emitir: (canal: string, carga: any) => void, id: (tipo: string) => string, agora: () => number}} */ {emitir, id, agora}) {
  /** @type {Map<string, any>} */ const sessoes = new Map();
  /** Cada pergunta que chegou ao servidor. @type {Array<{sessao: string, texto: string, id: string, steer: boolean}>} */ const recebidas = [];
  const estado = {vivo: true, ouvindo: true, envio: /** @type {'ok' | 'recusa' | 'resposta-perdida' | 'sem-chegar'} */ ('ok'), base: 1, seq: 0};
  const sse = (/** @type {string} */ type, /** @type {any} */ sessao, /** @type {any} */ data = {}) => {
    estado.seq += 1;
    if (estado.vivo && estado.ouvindo) emitir('casca-tutor-sse', {type, data: {sessionID: sessao.id, ...data}, ordem: estado.seq});
  };
  const abrirTurno = (/** @type {any} */ s, /** @type {string} */ pergunta) => { s.turno = {id: id('msg_a'), pergunta, texto: '', n: 0, comecou: false}; s.respostas.push(s.turno.id); s.partes.push([s.turno.id]); };
  const comecar = (/** @type {any} */ s) => {
    if (s.turno.comecou) return;
    s.turno.comecou = true;
    sse('session.step.started', s, {assistantMessageID: s.turno.id});
    sse('session.text.started', s, {assistantMessageID: s.turno.id});
  };
  const guardar = (/** @type {any} */ s) => {
    s.mensagens.push({id: s.turno.id, type: 'assistant', content: [{type: 'text', text: s.turno.texto}], time: {created: agora()}, tokens: {input: 1, output: 1, reasoning: 0, cache: {read: 0, write: 0}}, model: s.model});
  };
  const ok = (/** @type {any} */ data) => ({status: 200, payload: {data}});
  const nada = {status: 204, payload: null};
  const acoes = {
    ocupadas: () => [...sessoes.values()].filter((s) => s.turno).map((s) => s.id),
    /** Um pedaço da resposta. Cada pedaço é único no mundo e diz de que pergunta é. */
    pedaco(/** @type {string} */ sessao) {
      const s = sessoes.get(sessao);
      if (!s?.turno || !estado.vivo) return '';
      comecar(s);
      const delta = `[${s.turno.id}#${++s.turno.n}]`;
      s.turno.texto += delta;
      sse('session.text.delta', s, {assistantMessageID: s.turno.id, delta});
      return delta;
    },
    terminar(/** @type {string} */ sessao) {
      const s = sessoes.get(sessao);
      if (!s?.turno || !estado.vivo) return;
      acoes.pedaco(sessao);
      sse('session.text.ended', s, {assistantMessageID: s.turno.id, text: s.turno.texto});
      guardar(s);
      sse('session.step.ended', s, {assistantMessageID: s.turno.id});
      const steer = s.steer;
      s.steer = '';
      if (steer) { abrirTurno(s, steer); return; }
      s.turno = null;
      sse('session.execution.succeeded', s);
    },
    /** Responde com este texto e termina: é o que um pedido isolado (exercício, pergunta de seção) espera. */
    responder(/** @type {string} */ sessao, /** @type {string} */ texto) {
      const s = sessoes.get(sessao);
      if (!s?.turno || !estado.vivo) return;
      comecar(s);
      s.turno.texto = texto;
      sse('session.text.ended', s, {assistantMessageID: s.turno.id, text: texto});
      guardar(s);
      sse('session.step.ended', s, {assistantMessageID: s.turno.id});
      s.turno = null;
      sse('session.execution.succeeded', s);
    },
    /** A resposta segue em outra mensagem, como depois de uma ferramenta. */
    passo(/** @type {string} */ sessao) {
      const s = sessoes.get(sessao);
      if (!s?.turno || !estado.vivo) return;
      acoes.pedaco(sessao);
      sse('session.text.ended', s, {assistantMessageID: s.turno.id, text: s.turno.texto});
      guardar(s);
      sse('session.step.ended', s, {assistantMessageID: s.turno.id});
      s.turno = {...s.turno, id: id('msg_a'), texto: '', n: 0, comecou: false};
      s.partes.at(-1).push(s.turno.id);
    },
    falhar(/** @type {string} */ sessao) {
      const s = sessoes.get(sessao);
      if (!s?.turno || !estado.vivo) return;
      comecar(s);
      const error = {message: 'Falha inventada do provedor.'};
      /* O OpenCode grava as partes enquanto elas chegam. */
      if (s.turno.texto) guardar(s);
      sse('session.step.failed', s, {assistantMessageID: s.turno.id, error});
      s.turno = null; s.steer = '';
      sse('session.execution.failed', s, {error});
    },
    /** O processo do servidor morre: o turno em curso acaba ali. O histórico fica. */
    cair() {
      if (!estado.vivo) return;
      estado.vivo = false;
      for (const s of sessoes.values()) { if (s.turno?.texto) guardar(s); s.turno = null; s.steer = ''; }
      emitir('casca-tutor-sse-queda', {tentativa: 1});
    },
  };
  /** O `casca_tutor_subir`: servidor morto sobe de novo, com outra base. */
  const subir = () => { if (!estado.vivo) { estado.vivo = true; estado.base += 1; } return `http://127.0.0.1:${estado.base}`; };
  const sessao = (/** @type {any} */ s, /** @type {string} */ metodo, /** @type {string} */ resto, /** @type {any} */ corpo) => {
    if (metodo === 'GET' && !resto) return ok({id: s.id, model: s.model, ...(s.revert ? {revert: {messageID: s.revert}} : {})});
    if (metodo === 'POST' && resto === '/model') { s.model = corpo?.model; return nada; }
    if (metodo === 'GET' && resto === '/message') return ok(s.mensagens);
    if (metodo === 'POST' && resto === '/interrupt') {
      const havia = !!s.turno; const steer = s.steer;
      if (havia && s.turno.texto) guardar(s);
      s.turno = null; s.steer = '';
      if (havia) sse('session.execution.interrupted', s, {reason: 'user'});
      if (havia && steer && corpo?.resume) { sse('session.execution.started', s); abrirTurno(s, steer); }
      return ok({interrupted: havia});
    }
    if (metodo === 'POST' && resto === '/prompt') {
      if (estado.envio === 'recusa') return {status: 409, payload: {_tag: 'Refused'}};
      const steer = corpo?.delivery === 'steer' && !!s.turno;
      const mid = String(corpo?.id || id('msg_u'));
      recebidas.push({sessao: s.id, texto: String(corpo?.text || ''), id: mid, steer});
      s.mensagens.push({id: mid, type: 'user', text: String(corpo?.text || ''), time: {created: agora()}});
      if (steer) s.steer = String(corpo?.text || ''); else abrirTurno(s, String(corpo?.text || ''));
      return ok({type: 'user', id: mid, sessionID: s.id});
    }
    return nada;
  };
  /** O `casca_tutor_http`. */
  const http = (/** @type {{metodo: string, rota: string, corpo: string | null}} */ {metodo, rota, corpo: bruto}) => {
    const corpo = bruto ? JSON.parse(bruto) : null;
    const [rotaNua, consulta = ''] = rota.split('?');
    if (!estado.vivo) throw {code: 'ECONNREFUSED', message: 'recusado'};
    if (rotaNua === '/api/model') return ok([{id: 'modelo-um', providerID: 'opencode', name: 'Modelo Um', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}}]);
    if (rotaNua === '/api/model/default') return ok({id: 'modelo-um', providerID: 'opencode', name: 'Modelo Um'});
    if (rotaNua === '/api/mcp') return ok([{name: 'mesa', status: {status: 'connected'}}]);
    if (rotaNua === '/api/session' && metodo === 'POST') {
      const sid = String(corpo?.id || id('ses_'));
      if (!sessoes.has(sid)) sessoes.set(sid, {id: sid, model: corpo?.model || null, pasta: corpo?.location?.directory || '', mensagens: [], respostas: [], /** Por pergunta, as mensagens da resposta. */ partes: [], turno: null, steer: ''});
      return ok({id: sid, model: sessoes.get(sid).model});
    }
    if (rotaNua.startsWith('/api/experimental/')) return metodo === 'GET' ? ok([]) : nada;
    const casou = /^\/api\/session\/([^/]+)(.*)$/.exec(rotaNua);
    const s = casou && sessoes.get(decodeURIComponent(casou[1]));
    if (!casou || !s) return {status: 404, payload: {_tag: 'NotFound'}};
    const envia = metodo === 'POST' && casou[2] === '/prompt';
    if (envia && estado.envio === 'sem-chegar') throw {code: 'ECONNRESET', message: 'caiu antes'};
    const resposta = sessao(s, metodo, casou[2], consulta.includes('resume=true') ? {...corpo, resume: true} : corpo);
    if (envia && estado.envio === 'resposta-perdida') throw {code: 'ECONNRESET', message: 'caiu depois'};
    return resposta;
  };
  return {...acoes, estado, sessoes, recebidas, http, subir};
}

/**
 * A página do applet do GeoGebra (`public/ggb.html`) atrás do iframe: uma lista
 * de nomes de objeto. O desenho "salvo" é a lista em base64.
 * @param {{passar: (nome: string) => Promise<void>}} deps
 */
function criarPaginaGgb({passar}) {
  const pagina = {
    /** @type {string[]} */ objetos: [], epoca: /** @type {number | undefined} */ (undefined),
    /** O próximo pedido com este nome falha, uma vez. */ falhar: '',
    /** @type {(evento: any) => void} */ aoReceber: () => {},
  };
  const acoes = /** @type {Record<string, (a: any) => any>} */ ({
    estado: () => ({pronto: true}),
    base64: ({epoca}) => { pagina.epoca ??= epoca; return {data: b64DoDesenho(pagina.objetos) || null, epoch: pagina.epoca}; },
    restaurar: ({b64, epoca}) => { if (typeof epoca === 'number') pagina.epoca = epoca; pagina.objetos = desenhoDoB64(b64); return {ok: true}; },
    epoca: ({epoca}) => { pagina.epoca = epoca; return {ok: true}; },
    comando: ({comando}) => {
      const [nome, valor] = String(comando).split('=');
      if (!valor) return {ok: false};
      if (!pagina.objetos.includes(nome)) pagina.objetos.push(nome);
      return {ok: true};
    },
    resumo: () => ({objects: pagina.objetos.map((name) => ({name, command: '', definition: '', value: name})), count: pagina.objetos.length}),
    limpar: () => { pagina.objetos = []; return {ok: true}; },
  });
  /* As mensagens chegam na ordem em que saíram, mesmo com uma delas presa, e a
     resposta vem noutra tarefa: é outro documento. */
  let vez = Promise.resolve();
  const contentWindow = {postMessage: (/** @type {any} */ m) => {
    vez = vez.then(async () => {
      await passar(`ggb:${m.comando}`);
      await new Promise((seguir) => setImmediate(seguir));
      let resposta;
      const falha = pagina.falhar === m.comando;
      if (falha) pagina.falhar = '';
      try { if (falha) throw Error('applet ocupado'); resposta = {ok: true, resultado: acoes[m.comando]?.(m.argumentos || {}) ?? null}; } catch (erro) { resposta = {ok: false, erro: String(erro)}; }
      pagina.aoReceber({origin: 'mesa-ggb://app', source: contentWindow, data: {origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: m.id, ...resposta}});
    });
  }};
  const quadro = {style: {}, contentWindow, src: '', addEventListener: (/** @type {string} */ tipo, /** @type {() => void} */ fn) => { if (tipo === 'load') queueMicrotask(fn); }};
  const corpo = {appendChild: () => {}};
  return {pagina, documento: {createElement: () => quadro, querySelector: () => null, querySelectorAll: () => [], body: corpo, documentElement: corpo}};
}
/** @param {string[]} nomes */
export const b64DoDesenho = (nomes) => Buffer.from(nomes.join()).toString('base64');
/** @param {unknown} b64 @returns {string[]} */
export const desenhoDoB64 = (b64) => Buffer.from(String(b64 || ''), 'base64').toString().split(',').filter(Boolean);

/**
 * Uma Mesa inventada: disco, tutor e relógio, e quantas janelas o teste abrir.
 * @param {{plataforma?: string}} [opcoes]
 */
export function criarMesaSimulada({plataforma = 'darwin'} = {}) {
  const relogio = criarRelogio();
  let serie = 0;
  const id = (/** @type {string} */ tipo) => `${tipo}${String(++serie).padStart(6, '0')}`;
  const sorteio = crypto.createHash('sha256').update('mesa').digest();
  const cryptoFalso = {
    randomUUID: () => `00000000-0000-4000-8000-${String(++serie).padStart(12, '0')}`,
    getRandomValues: (/** @type {any} */ v) => { serie += 1; for (let i = 0; i < v.length; i += 1) v[i] = sorteio[(serie + i * 7) % 32] + serie; return v; },
    subtle: {digest: async (/** @type {any} */ alg, /** @type {any} */ dados) => {
      const h = crypto.createHash(String(alg?.name || alg).replace('-', '').toLowerCase()).update(new Uint8Array(dados.buffer ?? dados)).digest();
      return h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength);
    }},
  };
  /** O disco, que sobrevive às janelas. */
  const disco = {
    estadoJson: /** @type {string | null} */ (null),
    /** O `config.json`. @type {any} */
    config: {vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '', courses: CURSOS, hiddenCourses: [], desk: {panels: {}}},
    /** O texto de um `config.json` ilegível; vazio quando `config` vale. */
    configCru: '',
    /** @type {Record<string, any[]>} */ favoritos: {},
    conversas: /** @type {Map<string, string>} */ (new Map()), estudo: /** @type {Map<string, string>} */ (new Map()),
    /** As imagens que saem do JSON da conversa. */ anexos: /** @type {Map<string, string>} */ (new Map()),
    laterais: /** @type {Map<string, string>} */ (new Map()), pendentes: /** @type {Map<string, any>} */ (new Map()),
    /** O desenho atual do GeoGebra por matéria, e as construções guardadas. */
    desenhos: /** @type {Map<string, string>} */ (new Map()), guardadas: /** @type {Map<string, any[]>} */ (new Map()),
    livros: /** @type {Map<string, string>} */ (new Map()), copias: /** @type {Array<{nome: string, texto: string}>} */ ([]),
    atividades: criarLojaAtividadesFake({runtime: '/iso'}),
    pdfs: /** @type {Map<string, string[]>} */ (new Map([
      ['/iso/cursos/calculo/Lista.pdf', ['Derivada da soma no cálculo.']],
      ['/iso/cursos/fisica/Lista.pdf', ['Derivada da posição na física.']],
    ])),
  };
  /** O arquivo que não se lê vai para `copias` antes de ser trocado, como no Rust
   *  (`config_corrompida.rs`). @param {string} nome @param {string | null | undefined} texto @returns {boolean} */
  const guardarIlegivel = (nome, texto) => {
    if (texto == null) return false;
    try { JSON.parse(texto); return false; } catch { disco.copias.push({nome, texto}); return true; }
  };
  /** @type {Set<any>} */ const janelas = new Set();
  const emitirPara = (/** @type {any} */ janela, /** @type {string} */ canal, /** @type {any} */ carga) => {
    for (const fn of [...(janela.ouvintes.get(canal) || [])]) fn({payload: structuredClone(carga)});
  };
  const emitir = (/** @type {string} */ canal, /** @type {any} */ carga) => { for (const j of [...janelas]) emitirPara(j, canal, carga); };
  const tutor = criarTutorFalso({emitir, id, agora: relogio.agora});
  /** Chamadas que o teste segura: `segurar(nome)` faz as próximas esperarem o `soltar`. */
  const presas = {nomes: /** @type {Set<string>} */ (new Set()), fila: /** @type {Array<{nome: string, seguir: () => void}>} */ ([])};
  /** Comandos cuja próxima chamada o disco recusa. @type {Set<string>} */ const falhas = new Set();
  /** As que ele já recusou. @type {string[]} */ const recusadas = [];
  /** Pedidos de ferramenta respondidos. @type {Map<string, any>} */ const respostas = new Map();
  /** @type {Record<string, (a: any, janela: any) => any>} */ const extras = {};
  /** @type {Array<[string, any]>} */ const chamadas = [];
  /** Espera se o teste segurou esta etapa. @param {string} nome */
  const passar = async (nome) => { if (presas.nomes.has(nome)) await new Promise((r) => { presas.fila.push({nome, seguir: () => r(null)}); }); };
  const pendente = (/** @type {string} */ sessao) => disco.pendentes.get(sessao) || {items: [], attachments: [], pdfs: [], notebooks: [], held: false};

  /** A janela solta do lateral. `pedida`: o app a criou, e a página dela ainda não abriu. */
  const solta = {pedida: false, dona: /** @type {any} */ (null), janela: /** @type {any} */ (null)};
  /** Fecha a janela solta, pelo pedido da principal ou pelo botão do sistema. */
  const fecharSolta = () => {
    if (!solta.pedida) return;
    solta.pedida = false;
    solta.janela?.matar();
    solta.janela = null;
    if (solta.dona.viva) emitirPara(solta.dona, 'casca-sidechat-fechou', null);
  };

  /** @type {Record<string, (a: any, janela: any) => any>} */
  const comandos = {
    casca_config: () => { if (guardarIlegivel('estado.json', disco.estadoJson)) disco.estadoJson = null; return ({dir: '/iso', platform: plataforma, estadoJson: disco.estadoJson, pdf: null, medir: false, tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true}); },
    casca_config_ler: () => ({existe: true, vault_existe: false, config: disco.config}),
    casca_config_gravar: (a) => { disco.config = JSON.parse(a.configJson); return disco.config; },
    casca_bookmarks_ler: () => disco.favoritos,
    casca_bookmarks_gravar: (a) => { disco.favoritos = JSON.parse(a.storeJson); return null; },
    casca_gravar_estado: (a) => { disco.estadoJson = a.estadoJson; return null; },
    casca_pending_ler: (a, janela) => ({...structuredClone(pendente(a.sessao)), live: janela.tocadas.has(a.sessao)}),
    casca_fila_gravar: (a, janela) => { janela.tocadas.add(a.sessao); disco.pendentes.set(a.sessao, {...pendente(a.sessao), items: a.items, held: a.held === true}); return {...pendente(a.sessao), live: true}; },
    casca_tray_gravar: (a, janela) => { janela.tocadas.add(a.sessao); disco.pendentes.set(a.sessao, {...pendente(a.sessao), attachments: a.images, pdfs: a.pdfs, notebooks: a.notebooks}); return {...pendente(a.sessao), live: true}; },
    casca_listar_pdfs: (a) => [...disco.pdfs.keys()].filter((p) => p.startsWith(`${a.dir}/`)).map((p) => ({name: path.basename(p), path: p, folder: ''})),
    casca_pdf_resolver: (a) => ({caminho: a.caminho, mtimeMs: 1, tamanho: 10}),
    ler_pdf: (a) => Buffer.from(JSON.stringify(disco.pdfs.get(a.caminho) || [])).toString('base64'),
    casca_stat_simples: (a) => (disco.pdfs.has(a.caminho) || disco.arquivos.has(a.caminho) ? {ehArquivo: true, tamanho: 10, mtimeMs: 1} : null),
    casca_caminho_real: (a) => a.caminho,
    casca_xopp_canonico: (a) => (/\.xopp$/.test(a.caminho) ? a.caminho : null),
    casca_retomada_ler: () => null,
    casca_tutor_subir: () => tutor.subir(), casca_tutor_sse_abrir: () => null, casca_tutor_http: (a) => tutor.http(a),
    casca_tutor_perfil: () => [],
    casca_mesa_mcp_registrar: () => ({status: 200, connected: true}),
    casca_mesa_responder: (a) => { respostas.set(a.id, a.resultado); return true; },
    casca_zen_ao_vivo: () => [],
    casca_tutor_pasta_conversa: (a) => `/iso/opencode-workspaces/${a.id}`,
    casca_conversa_ler: (a) => disco.conversas.get(a.nome) ?? null,
    casca_conversa_gravar: (a) => { disco.conversas.set(a.nome, a.texto); return `/iso/conversations/${a.nome}`; },
    casca_conversa_turno_ler: (a) => disco.conversas.get(`${a.nome}.turn`) ?? null,
    casca_conversa_turno_gravar: (a) => { disco.conversas.set(`${a.nome}.turn`, a.texto); return null; },
    casca_conversa_turno_remover: (a) => disco.conversas.delete(`${a.nome}.turn`),
    casca_conversa_anexo_gravar: (a) => { const nome = `conversations/attachments/${a.nome.replace(/\.json$/, '')}/${a.anexo}`; disco.anexos.set(nome, a.base64); return `/iso/${nome}`; },
    casca_legado_ler_base64: (a) => disco.anexos.get(a.relativo) ?? null,
    casca_promocao_diarios_listar: () => [],
    casca_legado_listar: (a) => (a.pasta === 'conversations' ? [...disco.conversas.keys()].filter((n) => n.endsWith('.json')).map((n) => `conversations/${n}`) : []),
    casca_estudo_ler: (a) => disco.estudo.get(a.nome) ?? null,
    casca_estudo_gravar: (a) => { guardarIlegivel(a.nome, disco.estudo.get(a.nome)); disco.estudo.set(a.nome, a.texto); return null; },
    casca_cartao_gravar: (a) => { if (guardarIlegivel('cards.json', disco.estudo.get('cards.json'))) disco.estudo.delete('cards.json'); return gravarCartaoFake(disco.estudo, a); },
    casca_livros_listar: () => [],
    casca_livro_ler: (a) => disco.livros.get(`${a.id}/${a.nome}`) ?? null,
    casca_livro_gravar: (a) => { disco.livros.set(`${a.id}/${a.nome}`, a.base64); return null; },
    casca_ggb_cache_ler: (a) => disco.desenhos.get(a.id) ?? '',
    casca_ggb_cache_gravar: (a) => { disco.desenhos.set(a.id, a.valor); return null; },
    casca_ggb_cache_apagar: (a) => { disco.desenhos.delete(a.id); return null; },
    casca_sidechat_soltar: (_a, janela) => { solta.pedida = true; solta.dona = janela; return true; },
    casca_sidechat_fechar: () => { fecharSolta(); return true; },
    casca_sidechat_pedir: (a) => { emitirPara(solta.dona, 'casca-sidechat-pedido', a); return null; },
    casca_sidechat_responder: (a) => { if (solta.janela?.viva) emitirPara(solta.janela, 'casca-sidechat-resposta', a); return null; },
    casca_sidechat_avisar: (a) => { if (solta.janela?.viva) emitirPara(solta.janela, 'casca-sidechat-aviso', a); return null; },
    ...criarLivreFalso(disco),
    casca_ggb_guardados_ler: (a) => disco.guardadas.get(a.chave) ?? [],
    casca_ggb_guardados_gravar: (a) => { if (a.itens.length) disco.guardadas.set(a.chave, a.itens); else disco.guardadas.delete(a.chave); return null; },
  };

  /** Abre uma janela nova sobre o disco. @param {{rotulo?: string}} [opcoes] */
  async function abrirJanela({rotulo = 'principal'} = {}) {
    const alvo = new EventTarget();
    /** @type {any} */
    const janela = {rotulo, viva: true, ouvintes: new Map(), /** Filas escritas nesta execução. */ tocadas: new Set()};
    const dono = janela;
    const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (!janela.viva) return new Promise(() => {});
      /* O Tauri serializa: o objeto do shim nunca é o do disco. */
      const a = JSON.parse(JSON.stringify(args));
      chamadas.push([comando, a]);
      await passar(comando);
      if (comando === 'casca_tutor_http' && a.metodo === 'POST' && a.rota.endsWith('/prompt')) await passar('prompt');
      if (!janela.viva) return new Promise(() => {});
      if (falhas.delete(comando)) { recusadas.push(comando); throw `${comando}: o disco recusou`; }
      const valor = await (extras[comando] ? extras[comando](a, janela)
        : comando.startsWith('casca_atividade_loja_') ? disco.atividades.invoke(comando, a)
          : comando.startsWith('casca_lateral_') ? tratarComandoLateral(comando, a, {mapa: disco.laterais, base: '/iso'})
            : comandos[comando]?.(a, janela));
      if (!janela.viva) return new Promise(() => {});
      return valor === undefined ? null : structuredClone(valor);
    };
    /** @type {any} */
    const g = Object.create(globalThis);
    const mudo = () => {};
    Object.assign(g, {
      innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1,
      addEventListener: alvo.addEventListener.bind(alvo), removeEventListener: alvo.removeEventListener.bind(alvo), dispatchEvent: alvo.dispatchEvent.bind(alvo),
      __summaB7: {nucleos, ajudantes: {...ajudantes, pdfsAbertos: async () => [], mostrarLateralSalvo: async (/** @type {any} */ dados) => { janela.lateralSalvo?.(dados); }}},
      __TAURI__: {event: {listen: async (/** @type {string} */ canal, /** @type {any} */ fn) => {
        if (!janela.ouvintes.has(canal)) janela.ouvintes.set(canal, new Set());
        janela.ouvintes.get(canal).add(fn);
        return () => janela.ouvintes.get(canal)?.delete(fn);
      }}},
    });
    const definir = (/** @type {string} */ nome, /** @type {any} */ value) => Object.defineProperty(g, nome, {value, writable: true, configurable: true});
    definir('window', g); definir('globalThis', g); definir('document', undefined);
    definir('__TAURI_INTERNALS__', {invoke, metadata: {currentWindow: {label: rotulo}, currentWebview: {label: rotulo}}});
    definir('navigator', {language: 'pt-BR', languages: ['pt-BR'], platform: 'MacIntel', userAgent: ''});
    definir('location', {search: '', href: 'tauri://localhost/casca.html'});
    definir('crypto', cryptoFalso); definir('Date', relogio.DataVirtual);
    definir('console', {log: mudo, info: mudo, warn: mudo, error: mudo, debug: mudo});
    definir('setTimeout', (/** @type {any} */ fn, /** @type {any} */ ms, /** @type {any[]} */ ...a) => relogio.marcar(dono, fn, ms, a, false));
    definir('setInterval', (/** @type {any} */ fn, /** @type {any} */ ms, /** @type {any[]} */ ...a) => relogio.marcar(dono, fn, ms, a, true));
    definir('clearTimeout', relogio.desmarcar); definir('clearInterval', relogio.desmarcar);
    definir('performance', {now: () => relogio.agora() - INICIO, timeOrigin: INICIO});
    definir('requestAnimationFrame', (/** @type {any} */ fn) => relogio.marcar(dono, fn, 16, [], false));
    definir('Event', Event); definir('CustomEvent', CustomEvent);
    definir('__porDocumento', (/** @type {any} */ fn) => { janela.porDocumento = fn; });
    definir('__porLateral', (/** @type {any} */ gestos) => { janela.gestos = gestos; });
    definir('localStorage', undefined); definir('__importar', async () => ({
      GlobalWorkerOptions: {}, OPS: {},
      getDocument: ({data}) => {
        const paginas = JSON.parse(new TextDecoder().decode(data));
        return {destroy: async () => {}, promise: Promise.resolve({
          numPages: paginas.length, getMetadata: async () => ({info: {}}), destroy: async () => {},
          getPage: async (/** @type {number} */ n) => ({getTextContent: async () => ({items: [{str: paginas[n - 1]}]}), getOperatorList: async () => ({fnArray: [], argsArray: []}), view: [0, 0, 600, 800], cleanup() {}}),
        })};
      },
    }));
    janelas.add(janela);
    avaliar(...GLOBAIS.map((nome) => g[nome]));
    janela.g = g;
    /* O `desk` é um Proxy com `then`: nunca sai solto de uma função async. */
    janela.desk = () => g.desk;
    /** Dá à janela um GeoGebra; devolve a página do applet. */
    janela.abrirGgb = () => {
      const {pagina, documento} = criarPaginaGgb({passar});
      g.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn) => { if (tipo === 'message') pagina.aoReceber = fn; else alvo.addEventListener(tipo, fn); };
      janela.porDocumento(documento);
      return pagina;
    };
    /** Mata a janela agora: nada mais dela chega ao disco. */
    janela.matar = () => { janela.viva = false; janelas.delete(janela); relogio.esquecer(dono); janela.ouvintes.clear(); };
    await assentar();
    return janela;
  }

  return {
    solta, fecharSolta,
    /** A página da janela solta abre. */
    abrirSolta: async () => { solta.janela = await abrirJanela({rotulo: 'mesa-sidechat'}); return solta.janela; },
    disco, tutor, relogio, janelas, respostas, extras, chamadas, presas, falhas, recusadas,
    falhar: (/** @type {string} */ nome) => { falhas.add(nome); }, emitir, emitirPara, assentar, passar, abrirJanela,
    segurar: (/** @type {string} */ nome) => { presas.nomes.add(nome); },
    /** Solta as chamadas presas, na ordem; sem número, todas. */
    soltar: (/** @type {string} */ nome, n = Infinity) => {
      if (n === Infinity) presas.nomes.delete(nome);
      for (const item of presas.fila.filter((p) => p.nome === nome).slice(0, n)) { presas.fila.splice(presas.fila.indexOf(item), 1); item.seguir(); }
    },
    /** Espera uma promessa andando o relógio virtual (nunca o de verdade). */
    async esperar(/** @type {Promise<any>} */ promessa, limiteMs = 30000) {
      let fim = false;
      const marcada = Promise.resolve(promessa).finally(() => { fim = true; });
      marcada.catch(() => {});
      for (let ms = 0; ms <= limiteMs; ms += 50) { await assentar(); if (fim) return marcada; await relogio.andar(50); }
      throw Error('esperar: a chamada não voltou no prazo do relógio virtual');
    },
  };
}

/** Os textos de uma lista de mensagens, por papel. @param {any[]} mensagens @param {string} papel */
export const textosDe = (mensagens, papel) => (mensagens || []).filter((m) => m?.role === papel)
  .flatMap((m) => (Array.isArray(m.content) ? m.content : [{type: 'text', text: String(m.content ?? '')}]))
  .filter((p) => p?.type === 'text').map((p) => String(p.text));

/**
 * A tela da conversa principal, no lugar do renderer (que é o da 1.5.3): quem
 * decide enviar, guardar na fila, segurar e recolher. As regras de fila são os
 * módulos puros dele; o resto segue `chat.mjs`, `queue.mjs` e `state.mjs`.
 * @param {ReturnType<typeof criarMesaSimulada>} mesa @param {any} janela
 */
export function criarTela(mesa, janela) {
  const desk = janela.g.desk;
  const S = {
    conversa: '', curso: '', busy: false, ligado: false, trocando: false, incerta: false, cancelado: false, parou: false, armado: false,
    segurada: false, drenando: false, tentativa: '', erros: /** @type {string[]} */ ([]),
    /** @type {Array<{id: string, text: string}>} */ fila: [],
    /** Textos que voltaram ao campo de escrever. @type {string[]} */ campo: [],
    /** Falas cuja entrega ficou incerta. @type {string[]} */ incertas: [],
    /** Falas a caminho do servidor. @type {string[]} */ enviando: [],
    /** O que apareceu na tela, e em que conversa. @type {Array<{conversa: string, texto: string}>} */ visto: [],
    /** A última pergunta enviada, e as que o aluno mandou parar. */
    pergunta: '', /** @type {string[]} */ paradas: [],
    /** Mensagens que a última abertura devolveu. @type {any[]} */ aberta: [],
    /** Do que a última abertura devolveu: o rascunho, o tema, os cartões e as conversas da lista. */
    rascunho: '', tema: '', /** @type {any[]} */ cartoes: [], /** @type {string[]} */ lista: [],
  };
  let serie = 0;
  const gravarFila = () => { void desk.pendingSave({items: S.fila.map((i) => ({...i, refs: [], images: []})), held: S.segurada}).catch(() => {}); };
  const segurar = () => { S.segurada = true; gravarFila(); };
  /** @param {any} dados o que init, openSession, newSession e switchCourse devolvem */
  const adotar = (dados) => {
    S.conversa = String(dados.session || ''); S.curso = String(dados.courseId || S.curso);
    S.ligado = false; S.busy = false; S.parou = false; S.cancelado = false; S.armado = false;
    S.incerta = dados.conversationStatus?.uncertain === true;
    S.aberta = dados.messages || [];
    S.rascunho = String(dados.state?.draft ?? ''); S.tema = String(dados.state?.theme ?? S.tema);
    S.cartoes = dados.cards || []; S.lista = (dados.sessions || []).map((/** @type {any} */ x) => x.path);
    /* `queue.adopt`: sem `pending` a fila que está na tela não muda. */
    if (!dados.pending) return;
    S.fila = (dados.pending.items || []).map((/** @type {any} */ i) => ({id: i.id, text: i.text}));
    S.segurada = dados.pending.held === true || (S.fila.length > 0 && dados.pending.live !== true);
  };
  const drenar = async () => {
    if (S.drenando || !S.fila.length || S.segurada || S.busy || S.trocando || S.incerta || S.cancelado) return;
    S.drenando = true;
    const [item] = S.fila; const dona = S.conversa;
    const desfecho = await enviar(item.text, false);
    S.drenando = false;
    if (S.conversa !== dona || S.fila[0] !== item) return;
    if (desfecho === 'aceita') { S.fila.shift(); gravarFila(); } else { segurar(); if (desfecho === 'incerta') { S.fila.shift(); gravarFila(); } }
  };
  const ligar = async () => {
    const r = await desk.connect(); S.ligado = true;
    /* O histórico do connect cobre o da abertura (`connect-flight.mjs`). */
    if (r?.messages?.length || r?.cards?.length) { S.aberta = r.messages || []; S.cartoes = r.cards || []; }
    if (r?.sessions) S.lista = r.sessions.map((/** @type {any} */ x) => x.path);
    if (r?.conversationStatus) S.incerta = r.conversationStatus.uncertain === true;
  };
  /** @param {string} text @param {boolean} steer @returns {Promise<'aceita' | 'recusada' | 'incerta'>} */
  async function enviar(text, steer) {
    const attemptId = `t${++serie}-${text}`;
    S.tentativa = attemptId; S.enviando.push(text); S.pergunta = text;
    const sair = () => { S.enviando.splice(S.enviando.indexOf(text), 1); };
    let seguro = true;
    try {
      S.busy = true; S.armado = true;
      if (!S.ligado) await ligar();
      if (S.paradas.includes(text)) { sair(); S.busy = false; S.armado = false; return 'recusada'; }
      seguro = false;
      const r = await desk.prompt({text, attemptId, refs: [], images: [], steer});
      sair();
      if (r?.sent === false) {
        S.busy = false; S.erros.push(String(r.error));
        if (r.retryable === true) { S.armado = false; return 'recusada'; }
        S.incertas.push(text); S.incerta = S.incerta || r.uncertain === true;
        return 'incerta';
      }
      if (r?.streaming === false) S.busy = false;
      return 'aceita';
    } catch (erro) {
      sair(); S.busy = false; S.erros.push(String(/** @type {any} */ (erro)?.message || erro));
      if (seguro) { S.armado = false; return 'recusada'; }
      S.incertas.push(text);
      return 'incerta';
    }
  }
  desk.onEvent((/** @type {any} */ e) => {
    if (e.type === 'agent_start') { S.busy = true; S.parou = false; S.armado = true; }
    /* `staleEvent`: depois do Parar, ou sem envio nosso, nada pinta. */
    const pinta = !S.parou && (S.armado || S.busy);
    if (pinta && e.type === 'message_update' && e.assistantMessageEvent?.type === 'text_delta') S.visto.push({conversa: S.conversa, texto: e.assistantMessageEvent.delta});
    if (pinta && e.type === 'message_end') for (const texto of textosDe([e.message], 'assistant')) S.visto.push({conversa: S.conversa, texto});
    if (e.type === 'agent_settled') {
      const cancelado = e.cancelled === true || S.parou;
      S.parou = false; S.busy = false; S.armado = false;
      if (cancelado) S.cancelado = true;
      if (e.uncertain === true) S.incerta = true;
      if (cancelado || e.isError || e.uncertain) { if (S.fila.length) segurar(); } else void drenar();
    }
    if (e.type === 'desk_error' && e.fatal !== false) { S.busy = false; S.ligado = false; if (S.fila.length) segurar(); }
  });
  /** @param {() => Promise<any>} chamar */
  const trocar = async (chamar) => {
    if (S.trocando) return;
    S.trocando = true;
    try {
      const dados = await chamar();
      if (!dados) return;
      adotar(dados);
      await ligar();
    } catch (erro) { S.erros.push(String(/** @type {any} */ (erro)?.message || erro)); } finally { S.trocando = false; }
  };
  return {
    S,
    /** Um gesto que devolve a mesa inteira, como promover ou abrir um PDF; `null` não troca nada. */
    trocarPor: trocar,
    async abrir() { adotar(await desk.init()); await ligar().catch(() => {}); },
    ligar: () => ligar().catch((/** @type {any} */ e) => { S.erros.push(String(e?.message || e)); }),
    /** ⏎: ocupado, guarda na fila; livre, solta a fila segurada e envia. @param {string} text */
    async escrever(text) {
      if (S.busy) { S.fila.push({id: `fila-${++serie}`, text}); gravarFila(); return; }
      S.cancelado = false; S.segurada = false;
      if (await enviar(text, false) === 'recusada') S.campo.push(text);
    },
    /** ⌘⏎: ocupado, interrompe e envia agora. @param {string} text */
    async agora(text) {
      if (S.trocando) return;
      if (await enviar(text, S.busy) === 'recusada') S.campo.push(text);
    },
    async parar() { if (!S.busy) return; S.parou = true; S.paradas.push(S.pergunta); if (S.fila.length) segurar(); await desk.abort(S.tentativa).catch(() => {}); },
    /** "Enviar agora" da faixa. */
    async soltarFila() { if (!S.fila.length || S.busy || S.incerta) return; S.segurada = false; S.cancelado = false; gravarFila(); await drenar(); },
    /** @param {{sempre?: boolean}} [o] `sempre`: sem a trava do renderer, para provar a do host */
    async nova({sempre = false} = {}) { if (S.busy && !sempre) return; await trocar(() => desk.newSession(null)); },
    /** @param {string} conversa @param {{sempre?: boolean}} [o] */
    async abrirConversa(conversa, {sempre = false} = {}) { if ((S.busy && !sempre) || conversa === S.conversa) return; await trocar(() => desk.openSession(conversa)); },
    /** @param {string} curso @param {{sempre?: boolean}} [o] */
    async trocarCurso(curso, {sempre = false} = {}) { if ((S.busy && !sempre) || curso === S.curso) return; await trocar(() => desk.switchCourse(curso)); },
  };
}

/**
 * O painel do chat lateral de uma janela, no lugar de `sidechat.mjs`: o que a
 * pessoa vê nele (falas, resposta em curso, ocupado e aviso de incerta).
 * @param {ReturnType<typeof criarMesaSimulada>} mesa @param {any} janela
 */
export function criarPainelLateral(mesa, janela) {
  const {desk} = janela.g;
  const P = {
    id: '', rascunho: '', aoVivo: '', busy: false, incerta: false, enviando: false,
    /** @type {any[]} */ mensagens: [], /** @type {string[]} */ erros: [],
  };
  const adotar = (/** @type {any} */ dados) => {
    P.id = dados.id; P.mensagens = [...(dados.messages || [])]; P.busy = !!dados.busy; P.incerta = !!dados.uncertain; P.aoVivo = String(dados.live || ''); P.rascunho = String(dados.draft || '');
  };
  janela.lateralSalvo = adotar;
  desk.onSidechatEvent((/** @type {any} */ carga) => {
    if (!P.id || carga.id !== P.id) return;
    const e = carga.event;
    if (e.type === 'agent_start') { P.busy = true; P.aoVivo = ''; }
    if (e.type === 'message_update' && e.assistantMessageEvent?.type === 'text_delta') P.aoVivo += e.assistantMessageEvent.delta;
    if (e.type === 'message_end' && textosDe([e.message], 'assistant').length) { P.aoVivo = ''; P.mensagens.push(e.message); }
    if (e.type === 'agent_settled') {
      if (P.aoVivo) P.mensagens.push({role: 'assistant', content: [{type: 'text', text: P.aoVivo}]});
      P.aoVivo = ''; P.busy = false;
      if (e.uncertain) P.incerta = true;
    }
  });
  return {
    P, adotar,
    async abrir(novo = false) { adotar(await desk.sidechatOpen(novo ? {refs: [], fresh: true} : {refs: []})); },
    /** @param {string} text @returns {Promise<any>} */
    async perguntar(text) {
      if (!P.id || P.busy || P.enviando || P.incerta) return null;
      P.enviando = true; P.busy = true;
      const minha = {role: 'user', content: [{type: 'text', text}]};
      P.mensagens.push(minha);
      const r = await desk.sidechatPrompt({id: P.id, text}).catch((/** @type {any} */ e) => ({sent: false, error: String(e?.message || e)}));
      P.enviando = false;
      if (!r.sent) { P.busy = false; P.erros.push(String(r.error)); if (r.uncertain) P.incerta = true; else P.mensagens = P.mensagens.filter((m) => m !== minha); }
      else if (!r.streaming) P.busy = false;
      return r;
    },
    parar: () => desk.sidechatAbort({id: P.id}),
    /** Perguntas e respostas à vista, na ordem, com a que está em curso no fim. */
    texto: () => [...P.mensagens.flatMap((m) => textosDe([m], m.role)), ...(P.aoVivo ? [P.aoVivo] : [])],
  };
}
