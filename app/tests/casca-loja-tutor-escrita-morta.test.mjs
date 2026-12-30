// @ts-check
/* Escrita morta em `tutor-sessoes.json` removida (merge 0e387ff6,
   `conversa-loja-fiel`): a loja do tutor passou a `estado.json` +
   `conversations/opencode-<uuid>.json` e `lerLojaTutor` ficou sem chamadas,
   mas `casca-real/loja-tutor.mjs` ainda mantinha o `casca_estudo_gravar` em
   `tutor-sessoes.json`. Prova:
   - varredura estática do shim (fonte `casca-real/*.mjs` e `casca.html`
     gerado): nenhum `casca_estudo_gravar`/`invoke` grava `tutor-sessoes.json`
     e todo literal `tutor-sessoes.json` no código do shim é leitura
     (`casca_estudo_ler`);
   - comportamento com fake: envio (`prompt`) e troca de sessão
     (`newSession`/`openSession`) gravam no descritor/estado fiel e deixam
     `tutor-sessoes.json` intocado, sem `casca_estudo_gravar` para ele. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ARQUIVO_LOJA = 'tutor-sessoes.json';

/** Heurística de início de regex igual à de `scripts/guarda-sementes.mjs`. */
function iniciaRegex(/** @type {string} */ texto, /** @type {number} */ i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(texto[j])) j--;
  if (j < 0) return true;
  if ('=(,:[!&|?{};+-*%<>~^'.includes(texto[j])) return true;
  const antes = texto.slice(Math.max(0, j - 8), j + 1);
  return /\b(?:return|typeof|case|in|of|else|do)$/.test(antes);
}

/** Copia o código trocando comentários por espaços (strings/regex intactas). @param {string} texto */
function codigoVivo(texto) {
  const out = texto.split('');
  const n = texto.length;
  let i = 0;
  while (i < n) {
    const c = texto[i];
    const p = texto[i + 1];
    if (c === '/' && p === '/') {
      while (i < n && texto[i] !== '\n') { out[i] = ' '; i++; }
      continue;
    }
    if (c === '/' && p === '*') {
      out[i] = ' '; out[i + 1] = ' '; i += 2;
      while (i < n && !(texto[i] === '*' && texto[i + 1] === '/')) { if (texto[i] !== '\n') out[i] = ' '; i++; }
      if (i < n) { out[i] = ' '; out[i + 1] = ' '; i += 2; }
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < n) {
        if (texto[i] === '\\') { i += 2; continue; }
        if (texto[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === '/' && iniciaRegex(texto, i)) {
      i++;
      let emClasse = false;
      while (i < n) {
        if (texto[i] === '\\') { i += 2; continue; }
        if (texto[i] === '[') emClasse = true;
        else if (texto[i] === ']') emClasse = false;
        else if (texto[i] === '/' && !emClasse) { i++; break; }
        i++;
      }
      continue;
    }
    i++;
  }
  return out.join('');
}

/** Chamadas `invoke(...)` do código (com argumentos balanceados). @param {string} codigo */
function chamadasInvoke(codigo) {
  const res = [];
  const re = /\binvoke\s*\(/g;
  let m;
  while ((m = re.exec(codigo))) {
    const abre = m.index + m[0].length - 1;
    let prof = 0;
    let i = abre;
    let fim = -1;
    while (i < codigo.length) {
      const c = codigo[i];
      if (c === "'" || c === '"' || c === '`') {
        const q = c; i++;
        while (i < codigo.length) {
          if (codigo[i] === '\\') { i += 2; continue; }
          if (codigo[i] === q) { i++; break; }
          i++;
        }
        continue;
      }
      if (c === '(') prof++;
      else if (c === ')') { prof--; if (prof === 0) { fim = i; break; } }
      i++;
    }
    if (fim > abre) res.push({inicio: m.index, abre, fim, args: codigo.slice(abre + 1, fim)});
  }
  return res;
}

/** @param {string} nome @param {string} rotulo @param {string[]} [falhas] */
function varrerShim(nome, texto, falhas = []) {
  const codigo = codigoVivo(texto);
  const invokes = chamadasInvoke(codigo);
  const literalRe = new RegExp(`(['"\`])${ARQUIVO_LOJA.replace('.', '\\.')}\\1`, 'g');
  const aliases = new Set();
  const aliasRe = new RegExp(`\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(['"\`])${ARQUIVO_LOJA.replace('.', '\\.')}\\2`, 'g');
  let alias;
  while ((alias = aliasRe.exec(codigo))) aliases.add(alias[1]);

  /* Todo literal de tutor-sessoes.json no código do shim precisa estar numa
     chamada invoke de leitura (casca_estudo_ler), nunca em gravação. */
  let literal;
  while ((literal = literalRe.exec(codigo))) {
    const envolventes = invokes.filter((c) => c.abre < literal.index && literal.index < c.fim);
    const chamada = envolventes.sort((a, b) => (b.abre - b.fim) - (a.abre - a.fim))[0];
    if (!chamada) {
      falhas.push(`${nome}: literal '${ARQUIVO_LOJA}' fora de chamada invoke de leitura`);
      continue;
    }
    const primeiro = /^\s*(['"`])([^'"`]+)\1/.exec(chamada.args);
    if (primeiro?.[2] !== 'casca_estudo_ler') {
      falhas.push(`${nome}: invoke('${primeiro?.[2] || '?'}') escreve ${ARQUIVO_LOJA}`);
    }
  }

  /* Nenhuma chamada casca_estudo_gravar pode receber tutor-sessoes.json
     (direto ou por constante/alias do nome). */
  const ocorrencias = [...codigo.matchAll(/casca_estudo_gravar/g)];
  for (const ocorrencia of ocorrencias) {
    const chamada = invokes.find((c) => c.abre < ocorrencia.index && ocorrencia.index < c.fim);
    if (!chamada) {
      falhas.push(`${nome}: casca_estudo_gravar fora de invoke`);
      continue;
    }
    const args = chamada.args;
    if (args.includes(ARQUIVO_LOJA)) {
      falhas.push(`${nome}: casca_estudo_gravar grava ${ARQUIVO_LOJA}`);
    }
    for (const id of aliases) {
      if (new RegExp(`\\b${id}\\b`).test(args)) falhas.push(`${nome}: casca_estudo_gravar grava ${ARQUIVO_LOJA} via ${id}`);
    }
  }
  return falhas;
}

test('varredura: nenhum invoke/casca_estudo_gravar no shim (fonte e casca.html) escreve tutor-sessoes.json', () => {
  const falhas = [];
  const dirCasca = path.join(RAIZ, 'casca-real');
  const fontes = fs.readdirSync(dirCasca).filter((n) => n.endsWith('.mjs')).sort();
  assert.ok(fontes.includes('loja-tutor.mjs'), 'fonte do shim presente');
  for (const arquivo of fontes) {
    const texto = fs.readFileSync(path.join(dirCasca, arquivo), 'utf8');
    varrerShim(`casca-real/${arquivo}`, texto, falhas);
    const codigo = codigoVivo(texto);
    for (const morto of ['lerLojaTutor', 'normalizarLojaTutor']) {
      if (new RegExp(`\\b${morto}\\b`).test(codigo)) falhas.push(`casca-real/${arquivo}: ${morto} ainda existe`);
    }
  }
  const html = fs.readFileSync(path.join(RAIZ, 'casca.html'), 'utf8');
  const inicio = html.indexOf('<script>\n/* Shim');
  const fim = html.indexOf('\n</script>', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'bloco do shim presente em casca.html');
  const shimHtml = html.slice(inicio, fim);
  varrerShim('casca.html (shim gerado)', shimHtml, falhas);
  const codigoHtml = codigoVivo(shimHtml);
  for (const morto of ['lerLojaTutor', 'normalizarLojaTutor']) {
    if (new RegExp(`\\b${morto}\\b`).test(codigoHtml)) falhas.push(`casca.html: ${morto} ainda existe`);
  }
  assert.deepEqual(falhas, [], `escrita em ${ARQUIVO_LOJA} encontrada:\n${falhas.join('\n')}`);
});

const DIR_FAKE = '/tmp/casca-teste-loja-tutor-escrita-morta';
const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, gravacoes: string[], conversas: Map<string, string>, estadoJson: string | null, http: any[], eventos: Map<string, (carga: any) => void>, sesFake: number}} */
let cena;

function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: DIR_FAKE, estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorReal: false,
        tutorBinario: '/fake/opencode', capturarDisponivel: false};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoJson = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      cena.conversas.set(nome, String(args.texto || ''));
      return `${DIR_FAKE}/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') return cena.conversas.delete(`${String(args.nome || '')}.turn`);
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR_FAKE}/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_lateral_listar' || comando === 'casca_lateral_antiga_ler') return [];
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_estudo_ler') return cena.estudo.get(String(args.nome)) ?? null;
    if (comando === 'casca_estudo_gravar') {
      const nome = String(args.nome);
      cena.gravacoes.push(nome);
      cena.estudo.set(nome, args.texto);
      return null;
    }
    if (comando === 'registrar_log') return null;
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') {
        const corpo = args.corpo ? JSON.parse(args.corpo) : {};
        const id = corpo.id || `ses_fake_${++cena.sesFake}`;
        return {status: 200, payload: {data: {id}}};
      }
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
      if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (metodo === 'POST' && rota.endsWith('/prompt')) return aceitarPrompt(args);
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {
    estudo: new Map(), gravacoes: [], conversas: new Map(), estadoJson: null, http: [], eventos: new Map(), sesFake: 0,
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?loja-tutor-escrita-morta-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk};
}

test('comportamento: envio e troca de sessão do tutor com fake não escrevem tutor-sessoes.json', async () => {
  const {desk} = await carregarApp('envio-troca');
  const legado = JSON.stringify({
    counter: 7, current: 'ses_legado_opencode',
    sessions: [{
      id: 'ses_legado_opencode', path: 'tutor/ses_legado_opencode', label: 'Loja parada',
      preview: 'Não pode ser lida nem gravada', started: 1700000000000,
      engine: 'opencode', origin: 'mesa', model: '',
    }],
    selecao: null, resumos: {},
  });
  cena.estudo.set(ARQUIVO_LOJA, legado);

  const carga = await desk.connect('id-envio-troca');
  assert.match(String(carga.session), /\/conversations\/opencode-[0-9a-f-]{36}\.json$/,
    'connect usa a loja fiel (estado + descritor), não tutor-sessoes.json');
  assert.equal(cena.estudo.get(ARQUIVO_LOJA), legado, 'connect não grava tutor-sessoes.json');

  const envio = await desk.prompt({text: 'Pergunta enviada ao tutor fake.', attemptId: 't-envio'});
  assert.equal(envio.streaming, true, 'prompt aceito pelo tutor fake');
  assert.equal(cena.estudo.get(ARQUIVO_LOJA), legado, 'prompt não grava tutor-sessoes.json');

  /* Resposta em curso barra a troca (`assertIdle`, session-library-host.cjs:105). */
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: 'session.execution.succeeded', data: {}}});
  const nova = await desk.newSession();
  assert.match(String(nova.session), /\/conversations\/opencode-[0-9a-f-]{36}\.json$/);
  assert.notEqual(nova.session, carga.session, 'newSession troca para um descritor novo');
  assert.equal(cena.estudo.get(ARQUIVO_LOJA), legado, 'newSession não grava tutor-sessoes.json');

  const reaberta = await desk.openSession(carga.session);
  assert.equal(reaberta.session, carga.session, 'openSession volta à conversa anterior');
  const estado = JSON.parse(String(cena.estadoJson || '{}'));
  assert.equal(estado.session, carga.session, 'troca de sessão grava a corrente no estado');
  assert.equal(cena.estudo.get(ARQUIVO_LOJA), legado, 'troca de sessão não grava tutor-sessoes.json');
  assert.deepEqual(
    cena.gravacoes.filter((nome) => nome === ARQUIVO_LOJA),
    [],
    'nenhum casca_estudo_gravar de tutor-sessoes.json em envio/troca de sessão',
  );
  assert.ok([...cena.conversas.keys()].some((nome) => /^opencode-[0-9a-f-]{36}\.json$/.test(nome)),
    'descritor nativo gravado em conversations/opencode-<uuid>.json');
});
