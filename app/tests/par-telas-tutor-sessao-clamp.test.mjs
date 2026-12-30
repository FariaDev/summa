// @ts-check
/* Tela isolada `tutor-sessao-clamp` (prova do clamp de 2 linhas + reticências
   no `.conv-preview` da lista de sessões): a tela fica registrada no índice,
   o histórico anterior leva uma pergunta longa determinística sem quebra
   manual, e a semente/base/gesto de `tutor-sessao` continuam intactos. Não
   abre o app nem roda captura: monta a semente nos dois layouts e confere o
   descritor sintético. */
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {brotliDecompressSync} from 'node:zlib';

import {rotuloDaSessao} from '../casca-real/loja-sessoes.mjs';
import {displayUserText} from '../casca-real/text.mjs';
import {createI18n} from '../casca-real/src/i18n.mjs';
import sessionsCore from '../casca-real/src/generated/sessions.core.js';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';
import {OPCOES_TUTOR_SESSAO} from '../scripts/par-telas/tutor-apoio.mjs';
import {
  ID_SESSAO_ANTERIOR, INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NOME = 'tutor-sessao-clamp';
const PERGUNTA_MINIMA = 260;
const LARGURA_PREVIEW_PX = 530;
const LARGURA_MINIMA_3_LINHAS_PX = 1350;
const DEF = TELAS[NOME];
const BASE = TELAS['tutor-sessao'];
// Hash de `tutor-sessao` em `4bea433c` (Lote H incluiu `estudoStats: 'iniciado-congelado'`; pré-Lote H era `545e2540…`).
const HASH_TUTOR_SESSAO = 'cf3168ed15d36bddbf66e163469ebdb589dba4d0251f4b9f04836f198f09f929';
const BASE_CHAT = 'body>main>section#chat';
const DIA_MS = 24 * 60 * 60 * 1000;

/* Carrega `session-labels.mjs` real sem `casca-real/node_modules/marked`:
   mantém intacto o código de `sessionTitleOf`/`sessionNameParts` e redireciona
   apenas os imports de runtime do navegador (`state.mjs`, `ui-text.mjs`,
   `free-names.mjs`, `engine-facts.mjs`) para `i18n.mjs` + `pt-BR.json` reais. */
async function carregarSessionLabelsReal() {
  const dirSrc = path.join(RAIZ_TAURI, 'casca-real', 'src');
  const catalogo = JSON.parse(readFileSync(path.join(dirSrc, 'locales', 'pt-BR.json'), 'utf8'));
  const i18n = createI18n(catalogo, 'pt-BR');
  const fonte = readFileSync(path.join(dirSrc, 'session-labels.mjs'), 'utf8');
  const urlTutorHeader = pathToFileURL(path.join(dirSrc, 'generated', 'tutorheader.core.js')).href;
  const stubState = 'data:text/javascript,' + encodeURIComponent(
    'export const $ = () => null; export const S = {sessions: [], currentSession: "", engine: "opencode", workspace: null}; export const applyEngineData = () => {}; export const updateContextSummary = () => {};',
  );
  const urlI18n = pathToFileURL(path.join(dirSrc, 'i18n.mjs')).href;
  const urlCatalogo = pathToFileURL(path.join(dirSrc, 'locales', 'pt-BR.json')).href;
  const stubUiText = 'data:text/javascript,' + encodeURIComponent(
    `import {readFileSync} from 'node:fs';
     import {fileURLToPath} from 'node:url';
     import {createI18n} from ${JSON.stringify(urlI18n)};
     const i18n = createI18n(JSON.parse(readFileSync(fileURLToPath(${JSON.stringify(urlCatalogo)}), 'utf8')), 'pt-BR');
     export const t = i18n.t;
     export const text = i18n.text;
     export const formatDate = (value, opts) => new Intl.DateTimeFormat('pt-BR', opts).format(new Date(value));`,
  );
  const stubVazio = 'data:text/javascript,' + encodeURIComponent(
    'export const STORED_DEFAULT_FREE_TITLE = \'Sessão livre\'; export const displayFreeTitle = (s) => s; export const sessionEngine = (e) => e;',
  );
  const reescrita = fonte
    .replace("'./state.mjs'", JSON.stringify(stubState))
    .replace("'./generated/tutorheader.core.js'", JSON.stringify(urlTutorHeader))
    .replace("'./ui-text.mjs'", JSON.stringify(stubUiText))
    .replace("'./study/free-names.mjs'", JSON.stringify(stubVazio))
    .replace("'./engine-facts.mjs'", JSON.stringify(stubVazio))
    .replace("'./readable-math.mjs'", JSON.stringify(pathToFileURL(path.join(dirSrc, 'readable-math.mjs')).href));
  const modulo = await import('data:text/javascript;base64,' + Buffer.from(reescrita, 'utf8').toString('base64'));
  return {...modulo, i18n};
}

/* Espelha `ref153/lib.cjs:141-159` usando o núcleo gerado `sessions.core.js`
   do próprio repositório para provar paridade fiel × porte do rótulo. */
function formatSessionLabelFiel(started, preview) {
  const data = new Date(started);
  const visivel = sessionsCore.applyCuts(String(preview || ''), sessionsCore.mesaCuts());
  const cortado = sessionsCore.cutSuffixes(sessionsCore.mesaSuffix(), String(visivel || ''));
  const label = sessionsCore.formatSessionLabel('', cortado, false, true,
    data.getDate(), data.getMonth() + 1, data.getHours(), data.getMinutes());
  return label.startsWith('Conversa') ? `Sessão${label.slice('Conversa'.length)}` : label;
}

/* Lê larguras de glifo reais de `WixMadeforText.woff2` (sem dependência externa). */
function carregarMetricasInterface() {
  const buf = readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'src', 'fonts', 'WixMadeforText.woff2'));
  assert.equal(buf.toString('ascii', 0, 4), 'wOF2', 'WixMadeforText.woff2 válido');
  const numTables = buf.readUInt16BE(12);
  const knownTags = [
    'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca',
    'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea',
    'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL',
    'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'cvt ', 'feat', 'fmtx', 'fvar',
    'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat',
    'Gloc', 'Feat', 'Sill',
  ];
  const lerBase128 = (offset) => {
    let acc = 0;
    let o = offset;
    for (let i = 0; i < 5; i += 1) {
      const v = buf[o];
      o += 1;
      acc = (acc << 7) | (v & 0x7f);
      if (!(v & 0x80)) return [acc, o];
    }
    throw new Error('base128 inválido no WOFF2');
  };
  let off = 48;
  const tabelas = [];
  for (let i = 0; i < numTables; i += 1) {
    const flag = buf[off];
    off += 1;
    const ti = flag & 0x3f;
    const tag = ti === 0x3f ? buf.toString('ascii', off, (off += 4)) : knownTags[ti];
    const tx = (flag >> 6) & 0x3;
    let origLen;
    [origLen, off] = lerBase128(off);
    let txLen = origLen;
    if ((tag === 'glyf' || tag === 'loca') ? tx === 0 : tx !== 0) [txLen, off] = lerBase128(off);
    tabelas.push({tag, txLen});
  }
  const dados = brotliDecompressSync(buf.subarray(off));
  let cursor = 0;
  /** @type {Record<string, Buffer>} */
  const mapa = {};
  for (const t of tabelas) {
    mapa[t.tag] = dados.subarray(cursor, cursor + t.txLen);
    cursor += t.txLen;
  }
  const upem = mapa.head.readUInt16BE(18);
  const numHMetrics = mapa.hhea.readUInt16BE(34);
  const hmtx = mapa.hmtx;
  const cmap = mapa.cmap;
  let subOff = 0;
  for (let i = 0; i < cmap.readUInt16BE(2); i += 1) {
    const pid = cmap.readUInt16BE(4 + i * 8);
    const eid = cmap.readUInt16BE(6 + i * 8);
    const o = cmap.readUInt32BE(8 + i * 8);
    if ((pid === 3 && eid === 1) || pid === 0) {
      subOff = o;
      break;
    }
  }
  const segCount = cmap.readUInt16BE(subOff + 6) / 2;
  const endOff = subOff + 14;
  const startOff = endOff + segCount * 2 + 2;
  const deltaOff = startOff + segCount * 2;
  const rangeOff = deltaOff + segCount * 2;
  const gidDe = (cp) => {
    for (let i = 0; i < segCount; i += 1) {
      if (cp <= cmap.readUInt16BE(endOff + i * 2)) {
        const start = cmap.readUInt16BE(startOff + i * 2);
        if (cp < start) return 0;
        const delta = cmap.readInt16BE(deltaOff + i * 2);
        const ro = cmap.readUInt16BE(rangeOff + i * 2);
        if (ro === 0) return (cp + delta) & 0xffff;
        const gid = cmap.readUInt16BE(rangeOff + i * 2 + ro + (cp - start) * 2);
        return gid ? (gid + delta) & 0xffff : 0;
      }
    }
    return 0;
  };
  const larguraPx = (texto, px = 12) => {
    let soma = 0;
    for (const ch of texto) {
      const idx = Math.min(gidDe(ch.codePointAt(0) ?? 0), numHMetrics - 1);
      soma += (hmtx.readUInt16BE(idx * 4) * px) / upem;
    }
    return soma;
  };
  const quebrarLinhas = (texto, maxPx = LARGURA_PREVIEW_PX, px = 12) => {
    const linhas = [];
    let atual = '';
    for (const palavra of texto.split(' ')) {
      const cand = atual ? `${atual} ${palavra}` : palavra;
      if (larguraPx(cand, px) <= maxPx) {
        atual = cand;
        continue;
      }
      if (atual) {
        linhas.push(atual);
        atual = '';
      }
      if (larguraPx(palavra, px) <= maxPx) {
        atual = palavra;
        continue;
      }
      let pedaco = '';
      for (const ch of palavra) {
        if (larguraPx(pedaco + ch, px) > maxPx) {
          linhas.push(pedaco);
          pedaco = ch;
        } else {
          pedaco += ch;
        }
      }
      atual = pedaco;
    }
    if (atual) linhas.push(atual);
    return linhas;
  };
  return {larguraPx, quebrarLinhas};
}

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs};
}

function rotuloSessaoDe(ms) {
  const formatador = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
  return `Sessão de ${formatador.format(new Date(ms))}`;
}

function linhasMesaClamp() {
  const msgs = `${BASE_CHAT}>div#messages`;
  return [
    linha(BASE_CHAT, 'section', '', {id: 'chat'}),
    linha(`${BASE_CHAT}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Sessão', {
      id: 'session-title', 'aria-label': 'Sessão: Sessão atual. Abrir a lista de sessões da matéria',
    }),
    linha(msgs, 'div', '', {id: 'messages'}),
    linha(`${msgs}>article:nth-of-type(1)>div:nth-of-type(1)`, 'div', 'Você', {}),
    linha(`${msgs}>article:nth-of-type(1)>div:nth-of-type(2)>p:nth-of-type(1)`, 'p', 'o que é limite?', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(1)`, 'div', 'Tutor', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(2)>h2:nth-of-type(1)`, 'h2', 'Limite de uma função', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(2)>p:nth-of-type(1)`, 'p', 'Para conferir:', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(2)>p:nth-of-type(2)>math:nth-of-type(1)`, 'math', 'f(x) = x^2', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(2)>p:nth-of-type(3)>code:nth-of-type(1)`, 'code', 'quadrado(2)', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'const', {}),
    linha(`${msgs}>article:nth-of-type(2)>div:nth-of-type(2)>pre:nth-of-type(1)>code:nth-of-type(1)>span:nth-of-type(2)`, 'span', '// 4', {}),
    linha(`${BASE_CHAT}>div:nth-of-type(3)>textarea:nth-of-type(1)`, 'textarea', '', {
      id: 'composer-field', placeholder: 'Pergunte…', 'aria-label': 'Mensagem para o tutor',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(3)>button:nth-of-type(1)`, 'button', 'GPT', {
      id: 'model-indicator', 'aria-label': 'Tutor ligado: GPT. Modelo e esforço.',
    }),
    linha(`${BASE_CHAT}>div:nth-of-type(3)>button:nth-of-type(2)`, 'button', '', {
      id: 'send', 'aria-label': 'Enviar mensagem',
    }),
  ];
}

function linhasSessaoClamp(previewAnterior, {comoTextoProprio = false} = {}) {
  const pop = `${BASE_CHAT}>div:nth-of-type(1)>div:nth-of-type(4)`;
  const lista = `${pop}>div:nth-of-type(3)`;
  const atual = rotuloSessaoDe(INSTANTE_CONGELADO_MS);
  const tituloAnterior = String(previewAnterior || '').replace(/\s+/g, ' ').trim().slice(0, 40)
    || rotuloSessaoDe(INSTANTE_CONGELADO_MS - DIA_MS);
  const textoPreview = comoTextoProprio
    ? String(previewAnterior || '').replace(/\s+/g, ' ').trim().slice(0, 120)
    : String(previewAnterior || '');
  return [
    ...linhasMesaClamp(),
    linha(pop, 'div', '', {id: 'conversations-pop', role: 'dialog', 'aria-label': 'Sessões da matéria'}),
    linha(`${pop}>div:nth-of-type(1)>strong:nth-of-type(1)`, 'strong', 'Sessões da matéria', {}),
    linha(`${pop}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '×', {id: 'conv-close', 'aria-label': 'Fechar'}),
    linha(`${pop}>input:nth-of-type(1)`, 'input', '', {
      id: 'conv-search', role: 'combobox', placeholder: 'Buscar sessões', 'aria-label': 'Buscar sessões',
    }),
    linha(lista, 'div', '', {id: 'conv-list', role: 'listbox', 'aria-label': 'Sessões da matéria'}),
    linha(`${lista}>button:nth-of-type(1)`, 'button', '', {}),
    linha(`${lista}>button:nth-of-type(1)>span:nth-of-type(1)>span:nth-of-type(1)`, 'span', atual, {}),
    linha(`${lista}>button:nth-of-type(1)>span:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'atual', {}),
    linha(`${lista}>button:nth-of-type(2)`, 'button', '', {}),
    linha(`${lista}>button:nth-of-type(2)>span:nth-of-type(1)>span:nth-of-type(1)`, 'span', tituloAnterior, {}),
    linha(`${lista}>button:nth-of-type(2)>span:nth-of-type(2)`, 'span', textoPreview, {}),
    linha(`${pop}>div:nth-of-type(4)>button:nth-of-type(1)`, 'button', 'Organizar sessões…', {id: 'conv-library'}),
    linha(`${pop}>div:nth-of-type(4)>p:nth-of-type(1)`, 'p', 'Trocar mantém rascunho, fila e anexos.', {}),
  ];
}

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'tutor-sessao-clamp-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function semPastaEHistorico(opcoes) {
  const {pastaCurso, historico, ...resto} = opcoes;
  return resto;
}

test('registro: tutor-sessao-clamp existe no índice com id, estado, escopo e validarSessaoClamp próprio', () => {
  assert.ok(NOMES_TELAS.includes(NOME), `${NOME}: ausente em scripts/par-telas/index.mjs; esperado a tela registrada`);
  assert.ok(DEF, `${NOME}: sem definição no índice; esperado a tela registrada`);
  assert.equal(DEF.id, NOME, `${NOME}: id`);
  assert.equal(DEF.estado, 'mesa-limpa', `${NOME}: estado sem semente B.7, como tutor-sessao`);
  assert.equal(DEF.escopo?.descricao, '#chat', `${NOME}: escopo (a lista abre sobre o #chat)`);
  assert.equal(typeof DEF.fiel, 'function', `${NOME}: fluxo fiel`);
  assert.ok(Array.isArray(DEF.porte?.ops), `${NOME}: porte.ops deve ser array`);
  assert.equal(typeof DEF.validar, 'function', `${NOME}: validar`);
  assert.notEqual(DEF.validar, BASE.validar, `${NOME}: deve usar validarSessaoClamp próprio (não validarSessao)`);
  assert.equal(DEF.validar.name, 'validarSessaoClamp', `${NOME}: nome do validador`);
  assert.throws(() => DEF.validar([], {lado: 'fiel'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, `${NOME}: validarSessaoClamp recusa despejo vazio nomeando recebido/esperado`);
  const preview = DEF.opcoesEstado.historico.anterior.preview;
  DEF.validar(linhasSessaoClamp(preview), {lado: 'fiel'});
  DEF.validar(linhasSessaoClamp(preview.slice(0, 200)), {lado: 'porte'});
  DEF.validar(linhasSessaoClamp(preview.slice(0, 200), {comoTextoProprio: true}), {lado: 'porte'});
  assert.throws(() => DEF.validar(linhasSessaoClamp('Nenhuma mensagem ainda'), {lado: 'fiel'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /preview/i);
    return true;
  }, `${NOME}: validarSessaoClamp recusa despejo com "Nenhuma mensagem ainda" no lugar do preview longo`);
});

test('rotuloDaSessao cobre os cantos do núcleo sessions da fiel 1.5.3', () => {
  const started = new Date('2026-12-16T15:14:00').getTime();
  const previews = [
    '',
    'olá mundo',
    '  olá\n\n\tmundo  ',
    'olá\u00a0mundo',
    '/conferir',
    '/conferir página 2',
    '/conferirabc',
    'texto aqui\n[Contexto da Mesa] segredo',
    'texto aqui\n\n[Contexto da Mesa] segredo',
    'texto [Contexto da Mesa] segredo',
    'texto\n\n[Referências abertas x',
    'texto\n\n[Da Conversa] x',
  ];
  for (const preview of previews) {
    assert.equal(
      rotuloDaSessao({started, preview}),
      formatSessionLabelFiel(started, preview),
      `preview ${JSON.stringify(preview)}: rótulo do porte igual ao núcleo sessions da fiel`,
    );
  }
  assert.equal(rotuloDaSessao({started, preview: '/conferir'}), '16/12, 15:14 · Conferir Xournal++');
  assert.equal(rotuloDaSessao({started, preview: 'olá\u00a0mundo'}), '16/12, 15:14 · olá\u00a0mundo');
  assert.equal(
    rotuloDaSessao({started, preview: 'texto aqui\n[Contexto da Mesa] segredo'}),
    '16/12, 15:14 · texto aqui [Contexto da Mesa] segredo',
    'uma quebra simples não é o corte `\n\n`+marcador nem o espaço+marcador do núcleo',
  );
  const stamp = 1797444855144;
  assert.equal(
    rotuloDaSessao({started: 0, preview: '', path: `/tmp/pi-${stamp}.jsonl`}),
    rotuloDaSessao({started: stamp, preview: ''}),
    'sem started, o rótulo cai no timestamp pi-<ms>.jsonl como formatSessionLabel',
  );
  const casca = readFileSync(path.join(RAIZ_TAURI, 'casca.html'), 'utf8');
  assert.ok(casca.includes('const sessionsCore = (() =>'), 'casca.html embute sessions.core.js para o shim clássico');
  assert.ok(casca.includes('function rotuloDaSessaoFallback('), 'casca.html regenerado carrega o rotuloDaSessao do núcleo');
  assert.equal(/import sessionsCore/.test(casca), false, 'import ESM de sessionsCore não pode sobrar no shim clássico');
});

test('DOM real: startsWith(lead) é false com rotuloDaSessao, sessionNameParts e formatSessionLabel fiel', async () => {
  const fonteConv = readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'src', 'course-conversations.mjs'), 'utf8');
  assert.match(fonteConv, /const lead=entry\.title\.replace\(\/…\$\/,''\)\.trim\(\);/,
    'course-conversations.mjs mantém o cálculo de lead');
  assert.match(fonteConv, /if\(!entry\.preview\|\|!lead\|\|!entry\.preview\.startsWith\(lead\)\)\{/,
    'course-conversations.mjs mantém a condição de criação de <span class="conv-preview">');

  const {sessionNameParts} = await carregarSessionLabelsReal();
  const started = INSTANTE_CONGELADO_MS - DIA_MS;
  const previewBruto = DEF.opcoesEstado.historico.anterior.preview;
  const previewTruncado = previewBruto.slice(0, 200);

  for (const [rotulo, valor] of [['bruto', previewBruto], ['slice(0,200)', previewTruncado]]) {
    const labelPorte = rotuloDaSessao({started, preview: valor});
    const labelFiel = formatSessionLabelFiel(started, valor);
    assert.equal(labelPorte, labelFiel, `${rotulo}: rótulo igual entre porte (loja-sessoes) e fiel (sessions.core)`);

    const namePorte = sessionNameParts({label: labelPorte, started});
    const nameFiel = sessionNameParts({label: labelFiel, started});
    const entryPreview = displayUserText(valor);

    const leadPorte = namePorte.name.replace(/…$/, '').trim();
    const leadFiel = nameFiel.name.replace(/…$/, '').trim();
    assert.ok(leadPorte.length === 40, `${rotulo}: lead esperado com 40 chars; recebido ${leadPorte.length}`);
    assert.equal(entryPreview.startsWith(leadPorte), false,
      `${rotulo} (porte): entry.preview.startsWith(lead) deve ser false para criar <span class="conv-preview">`);
    assert.equal(entryPreview.startsWith(leadFiel), false,
      `${rotulo} (fiel): entry.preview.startsWith(lead) deve ser false para criar <span class="conv-preview">`);

    // A condição exata de course-conversations.mjs:192 precisa resultar em true (cria .conv-preview).
    const criaSpanPorte = !entryPreview || !leadPorte || !entryPreview.startsWith(leadPorte);
    const criaSpanFiel = !entryPreview || !leadFiel || !entryPreview.startsWith(leadFiel);
    assert.equal(criaSpanPorte, true, `${rotulo} (porte): <span class="conv-preview"> deve ser criado no DOM`);
    assert.equal(criaSpanFiel, true, `${rotulo} (fiel): <span class="conv-preview"> deve ser criado no DOM`);
    // O título (40 chars) nunca satisfaz o preview longo do validador (120 chars).
    assert.ok(entryPreview.length === valor.length, `${rotulo}: displayUserText não deve cortar o texto`);
    assert.equal(leadPorte.includes(previewTruncado.replace(/\s+/g, ' ').trim().slice(0, 120)), false,
      `${rotulo}: o título sozinho não pode passar por .conv-preview em validarSessaoClamp`);
  }

  // Controle negativo: sem o espaço duplo, o bug real suprimiria .conv-preview.
  const previewSimples = previewBruto.replace(/\s+/g, ' ');
  const labelSimples = rotuloDaSessao({started, preview: previewSimples});
  const leadSimples = sessionNameParts({label: labelSimples, started}).name.replace(/…$/, '').trim();
  assert.equal(displayUserText(previewSimples.slice(0, 200)).startsWith(leadSimples), true,
    'controle negativo: preview sem espaço duplo é suprimido por startsWith(lead)');
});

test('largura real: após slice(0, 200), preview ultrapassa com folga 1.060 px e quebra em 3+ linhas em 530 px', () => {
  const {larguraPx, quebrarLinhas} = carregarMetricasInterface();
  const preview = DEF.opcoesEstado.historico.anterior.preview;
  const aposCorte = displayUserText(preview.slice(0, 200));
  const visivel = aposCorte.replace(/\s+/g, ' ').trim();
  const largura = larguraPx(visivel, 13);
  const linhas = quebrarLinhas(visivel, LARGURA_PREVIEW_PX, 13);

  assert.equal(aposCorte.length, 200, 'corte de apoio-shim.mjs:1615 preserva exatamente 200 chars');
  assert.ok(largura >= LARGURA_MINIMA_3_LINHAS_PX,
    `largura em Wix Madefor Text 13px = ${largura.toFixed(1)}px; esperado >= ${LARGURA_MINIMA_3_LINHAS_PX}px (2 linhas = 1060px)`);
  assert.ok(linhas.length >= 3,
    `quebra em ${LARGURA_PREVIEW_PX}px gerou ${linhas.length} linha(s); esperado >= 3`);
  assert.ok(larguraPx(linhas[2], 13) >= 250,
    `3ª linha com ${larguraPx(linhas[2], 13).toFixed(1)}px; esperado >= 250px para reticências visíveis`);
  // Garante que não há padding por espaços excessivos nem quebra manual.
  assert.equal((preview.match(/  /g) || []).length, 1, 'exatamente um espaço duplo (mecanismo anti-startsWith(lead))');
  assert.equal(preview.includes('   '), false, 'sem sequência de 3+ espaços');
});

test('opções: pergunta e preview anterior com >=260 caracteres e sem quebra manual; resposta curta e turno atual de tutor-sessao', () => {
  const opcoes = DEF.opcoesEstado;
  assert.ok(opcoes && typeof opcoes === 'object', `${NOME}: opcoesEstado deve ser objeto; recebido ${JSON.stringify(opcoes)}`);
  assert.equal(opcoes.pastaCurso, 'curso-tutor-sessao-clamp', `${NOME}: pasta própria do curso`);
  const anterior = opcoes.historico?.anterior;
  assert.ok(anterior && typeof anterior === 'object', `${NOME}: historico.anterior ausente; esperado {pergunta, resposta, preview}`);
  assert.equal(typeof anterior.pergunta, 'string', `${NOME}: pergunta anterior deve ser texto`);
  assert.ok(anterior.pergunta.length >= PERGUNTA_MINIMA,
    `${NOME}: pergunta anterior com ${anterior.pergunta.length} caracteres; esperado >= ${PERGUNTA_MINIMA} para 3+ linhas no clamp de 2`);
  assert.equal(anterior.pergunta.includes('\n'), false, `${NOME}: pergunta anterior tem quebra manual \\n; esperado uma linha só (o clamp quebra)`);
  assert.equal(anterior.pergunta.includes('\r'), false, `${NOME}: pergunta anterior tem retorno de carro; esperado uma linha só`);
  assert.equal(anterior.preview, anterior.pergunta, `${NOME}: preview anterior deve ser igual à pergunta longa`);
  assert.notEqual(anterior.pergunta, OPCOES_TUTOR_SESSAO.historico.anterior.pergunta,
    `${NOME}: pergunta anterior igual à de tutor-sessao; esperado texto próprio da prova do clamp`);
  assert.equal(typeof anterior.resposta, 'string', `${NOME}: resposta anterior deve ser texto`);
  assert.ok(anterior.resposta.trim() !== '', `${NOME}: resposta anterior vazia; esperado resposta curta`);
  assert.ok(anterior.resposta.length < anterior.pergunta.length / 2,
    `${NOME}: resposta anterior com ${anterior.resposta.length} caracteres; esperado curta (menos da metade da pergunta)`);
  assert.equal(opcoes.historico.pergunta, OPCOES_TUTOR_SESSAO.historico.pergunta, `${NOME}: turno atual mantém a pergunta de tutor-sessao`);
  assert.equal(opcoes.historico.resposta, OPCOES_TUTOR_SESSAO.historico.resposta, `${NOME}: turno atual mantém a resposta de tutor-sessao`);
});

test('intactos: OPCOES_TUTOR_SESSAO e tutor-sessao.mjs seguem como estavam', () => {
  assert.equal(Object.isFrozen(OPCOES_TUTOR_SESSAO), true, 'OPCOES_TUTOR_SESSAO congelado');
  assert.equal(OPCOES_TUTOR_SESSAO.pastaCurso, 'curso-tutor-sessao', 'OPCOES_TUTOR_SESSAO.pastaCurso intacto');
  assert.equal(OPCOES_TUTOR_SESSAO.historico.anterior.pergunta, 'O que é uma derivada?',
    'OPCOES_TUTOR_SESSAO.historico.anterior.pergunta intacta');
  assert.equal(OPCOES_TUTOR_SESSAO.historico.anterior.resposta, 'A derivada mede a taxa de variação instantânea de uma função.',
    'OPCOES_TUTOR_SESSAO.historico.anterior.resposta intacta');
  assert.ok(BASE, 'tela tutor-sessao ausente');
  assert.equal(BASE.opcoesEstado, OPCOES_TUTOR_SESSAO, 'tutor-sessao usa OPCOES_TUTOR_SESSAO sem cópia');
  const fonte = readFileSync(path.join(RAIZ_TAURI, 'scripts', 'par-telas', 'tutor-sessao.mjs'), 'utf8');
  assert.match(fonte, /id: 'tutor-sessao'/, 'tutor-sessao.mjs mantém o id');
  assert.match(fonte, /opcoesEstado: OPCOES_TUTOR_SESSAO,/, 'tutor-sessao.mjs mantém OPCOES_TUTOR_SESSAO');
  assert.doesNotMatch(fonte, /tutor-sessao-clamp/, 'tutor-sessao.mjs não referencia a tela do clamp');
});

test('mesma semente/bounds/gesto: base de tutor-sessao, janela 1190x763 e o mesmo clique em #session-title', () => {
  assert.equal(DEF.estado, BASE.estado, `${NOME}: mesma semente (estado) de tutor-sessao`);
  assert.equal(DEF.escopo?.descricao, BASE.escopo?.descricao, `${NOME}: mesmo escopo de tutor-sessao`);
  assert.deepEqual(semPastaEHistorico(DEF.opcoesEstado), semPastaEHistorico(OPCOES_TUTOR_SESSAO),
    `${NOME}: base (semRevisao/estudo/sidechat/bounds/kindCurso) igual à de tutor-sessao`);
  assert.deepEqual(DEF.opcoesEstado.bounds, {x: 40, y: 50, width: 1190, height: 763}, `${NOME}: bounds de tutor-sessao`);
  assert.deepEqual(DEF.porte.ops, BASE.porte.ops, `${NOME}: mesmo lançamento de gestos de tutor-sessao`);
  assert.deepEqual(DEF.porte.ops, ['activate', 'click', '0.7975', '0.1258', 'wait', '1500'],
    `${NOME}: clique em #session-title no centro (949, 96) da viewport 1190x731`);
  assert.equal(DEF.porte.ops.includes('moveabs'), false, `${NOME}: o runner move o ponteiro no fim`);
});

test('semente: preview longo vai para o descritor anterior e sessions nos dois lados com hash igual', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado(DEF.estado, {
      ...DEF.opcoesEstado, lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
    });
    const porte = montarEstadoTravado(DEF.estado, {
      ...DEF.opcoesEstado, lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
    });
    assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${NOME}: hash fiel`);
    assert.equal(fiel.hash, porte.hash, `${NOME}: hash fiel x porte`);
    const previewEsperado = DEF.opcoesEstado.historico.anterior.preview;
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const conferencia = conferirEstadoTravado({nome: DEF.estado, lado, raiz: montado.raiz, hashDeclarado: montado.hash});
      assert.equal(conferencia.ok, true, `${NOME} (${lado}): confere (${conferencia.divergencias.join('; ')})`);
      const inicioAnterior = INSTANTE_CONGELADO_MS - DIA_MS;
      const anteriorCaminho = path.join(montado.raiz, 'conversations', `opencode-${ID_SESSAO_ANTERIOR}.json`);
      const anterior = lerJson(anteriorCaminho);
      assert.equal(anterior.started, inicioAnterior, `${lado}: started da sessão anterior (−24 h)`);
      assert.equal(anterior.preview, previewEsperado, `${lado}: preview longo no descritor da sessão anterior`);
      assert.deepEqual(anterior.messages, [
        {role: 'user', content: [{type: 'text', text: DEF.opcoesEstado.historico.anterior.pergunta}], timestamp: inicioAnterior + 1000},
        {role: 'assistant', content: [{type: 'text', text: DEF.opcoesEstado.historico.anterior.resposta}], timestamp: inicioAnterior + 2000},
      ], `${lado}: turno anterior com a pergunta longa e a resposta curta no descritor`);
      const estado = lerJson(lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json'));
      const sessoes = estado.courseStates?.['curso-b1']?.sessions;
      assert.equal(Array.isArray(sessoes) && sessoes.length, 2, `${lado}: duas sessões na lista do curso (atual + anterior)`);
      assert.equal(sessoes[0].preview, '', `${lado}: sessão atual mantém preview vazio`);
      assert.equal(sessoes[1].preview, previewEsperado, `${lado}: entrada anterior em sessions leva o preview longo`);
    }
    assert.throws(() => montarEstadoTravado(DEF.estado, {
      ...DEF.opcoesEstado,
      lado: 'fiel',
      raiz: path.join(base, 'invalido'),
      tema: 'claro',
      instanteMs: INSTANTE_CONGELADO_MS,
      historico: {
        ...DEF.opcoesEstado.historico,
        anterior: {...DEF.opcoesEstado.historico.anterior, preview: 123},
      },
    }), /historico\.anterior\.preview=123; esperado string/, 'recusa historico.anterior.preview não-string');
  });
});

test('sem regressão: tutor-sessao original continua com preview vazio e hash intacto', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado(BASE.estado, {
      ...BASE.opcoesEstado, lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
    });
    const porte = montarEstadoTravado(BASE.estado, {
      ...BASE.opcoesEstado, lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
    });
    assert.equal(fiel.hash, HASH_TUTOR_SESSAO, 'tutor-sessao (fiel): hash intacto');
    assert.equal(porte.hash, HASH_TUTOR_SESSAO, 'tutor-sessao (porte): hash intacto');
    for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
      const anterior = lerJson(path.join(montado.raiz, 'conversations', `opencode-${ID_SESSAO_ANTERIOR}.json`));
      assert.equal(anterior.preview, '', `${lado}: descritor anterior de tutor-sessao mantém preview vazio`);
      const estado = lerJson(lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json'));
      const sessoes = estado.courseStates?.['curso-b1']?.sessions;
      assert.equal(sessoes[0].preview, '', `${lado}: sessions[0].preview de tutor-sessao vazio`);
      assert.equal(sessoes[1].preview, '', `${lado}: sessions[1].preview de tutor-sessao vazio`);
    }
  });
});
