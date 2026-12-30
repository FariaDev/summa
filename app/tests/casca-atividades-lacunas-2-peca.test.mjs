// @ts-check
/* Lacunas de comportamento das atividades/peças restantes (RESULTADO-ATIVIDADES-ERROS-FIEL §3):
   A. escopo novo por escopo/`invalidate()` (`desk/activity-host.cjs:40-53,215`;
      chamadores de `invalidate()`: `desk/main.cjs:450`, `desk/tutor-bridge-host.cjs:109-110,141`);
   B. ordem do publish (prévia → medição → guarda → escopo → alvo → normalização;
      `desk/activity-host.cjs:105-136`; `desk/activity-store.cjs:453`) e
      `publishPreview` com `previaId` malformado → `previewMissing` (`:141-148`);
   C. overlay de estado em memória com teto 512 e remoção em falha
      (`desk/activity-store.cjs:314-317,538-539,557-564`) e índice antes de
      id/versão (`:437-440,533-537,550-553`);
   D. `activityColumn` (`desk/activity-host.cjs:183-187`), `piece-inspect`
      (`desk/activity-host.cjs:198-214`) e picks por `normalizeSpec`
      (`desk/activity-piece.cjs:16-26,53-55`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca, normalizarPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake, caminhoEstado, caminhoIndice} from './apoio-loja-atividades-fake.mjs';

const SPEC = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some',
  html: '<p>1</p>', css: '', js: '',
};
const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); }',
};

function criarMundo({idioma = 'pt-BR', deps = {}, conversa = 'sess-1'} = {}) {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const documentos = new Map();
  const comandos = [];
  let lerEstadoFalha = false;
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push(comando);
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando === 'casca_atividade_loja_ler_state' && lerEstadoFalha) throw new Error('leitura do estado falhou');
    if (comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const peca = criarMetodosPeca({idioma: () => idioma});
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => idioma,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
    checkPiece: async (/** @type {any} */ spec, /** @type {any} */ entradas) => peca.verificarRoteiro(spec.peca, entradas || {}),
    ...deps,
  });
  return {
    cartao, estudo, loja, documentos, comandos, peca,
    setLerEstadoFalha: (valor) => { lerEstadoFalha = valor; },
    escopo: () => cartao.capturarEscopoAtividade(),
  };
}

test('coluna D: activityColumn arredonda, limita 200..2000, mantém default 360 e devolve {width} (activity-host.cjs:183-187)', async () => {
  const mundo = criarMundo();
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: 100}), {width: 360}, 'inválido mantém 360');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: 350.6}), {width: 351}, 'arredonda 350.6 → 351');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: 199.4}), {width: 351}, '199.4 arredonda 199 e mantém anterior');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: 199.6}), {width: 200}, '199.6 arredonda 200 (mínimo)');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: 2000.4}), {width: 2000}, '2000.4 arredonda 2000 (máximo)');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: 2000.6}), {width: 2000}, '2000.6 arredonda 2001 e mantém anterior');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn({width: Number.NaN}), {width: 2000}, 'NaN mantém anterior');
  assert.deepEqual(await mundo.cartao.metodos.activityColumn(420.2), {width: 420}, 'entrada numérica do renderer do porte');
});

test('peça D: piece-inspect recusa peça ausente (MISSING) e entradas desconhecidas (BAD_INPUT) (activity-host.cjs:198-214)', async () => {
  const {erroPecaIdAusente, validarEntradasVerPeca} = await import('../casca-real/peca-shim.mjs');
  assert.equal(typeof erroPecaIdAusente, 'function', 'erro MISSING do viewPiece existe (activity-host.cjs:204,206)');
  assert.equal(typeof validarEntradasVerPeca, 'function', 'validação de entradas do viewPiece existe (activity-host.cjs:209-211)');
  const faltando = erroPecaIdAusente('act-naoexiste1');
  assert.equal(faltando.name, 'ActivityStoreError');
  assert.equal(faltando.code, 'MISSING');
  assert.equal(faltando.message, 'pecaId inválido: recebido "act-naoexiste1"; esperado peça do Quadro nesta conversa');

  const spec = {peca: normalizarPeca(PECA_OK)};
  assert.doesNotThrow(() => validarEntradasVerPeca(spec, {alvo: '9'}));
  let erro = null;
  try {
    validarEntradasVerPeca(spec, {alvo: '9', extra: '1'});
  } catch (capturado) {
    erro = /** @type {any} */ (capturado);
  }
  assert.ok(erro, 'entrada desconhecida recusa');
  assert.equal(erro.name, 'ActivityStoreError');
  assert.equal(erro.code, 'BAD_INPUT');
  assert.equal(erro.message, 'entradas inválido: recebido "extra"; esperado alvo');

  const semDeclaradas = {peca: normalizarPeca({...PECA_OK, entradas: {}})};
  assert.throws(
    () => validarEntradasVerPeca(semDeclaradas, {qualquer: 'x'}),
    (/** @type {any} */ e) => e.code === 'BAD_INPUT' && e.message === 'entradas inválido: recebido "qualquer"; esperado sem entradas',
  );
});

test('peça D: montarPayloadPeca/VerPeca por normalizarSpecAtividade (trim, 64 KiB, ordem/nomes e hash preservado)', () => {
  const peca = criarMetodosPeca({idioma: () => 'pt-BR'});

  /* Trim em title/objective (peca.titulo cru fica no kit); ordem e nomes dos campos. */
  const comEspacos = peca.montarPayloadPeca({...PECA_OK, titulo: '  Busca linear  ', alternativeMarkdown: 'Busca passo a passo'});
  assert.equal(comEspacos.spec.title, 'Busca linear', 'title recebe trim (desk/activity-store.cjs:119)');
  assert.equal(comEspacos.spec.objective, 'Busca linear', 'objective recebe trim (desk/activity-store.cjs:120)');
  assert.equal(comEspacos.spec.peca.titulo, '  Busca linear  ', 'peca.titulo não leva trim (requireString)');
  assert.deepEqual(Object.keys(comEspacos.spec), ['title', 'objective', 'alternativeMarkdown', 'html', 'css', 'js', 'katex', 'peca'],
    'ordem dos campos de normalizeSpec (desk/activity-store.cjs:118-129)');
  assert.throws(
    () => peca.montarPayloadPeca({...PECA_OK, titulo: undefined, alternativeMarkdown: undefined}),
    (/** @type {any} */ erro) => erro.name === 'ActivityStoreError' && erro.code === 'BAD_SPEC'
      && erro.message === 'Atividade: title recebeu undefined; esperado string(1..160).',
    'title/objective/alternative vêm antes de peca com os nomes do contrato (normalizeSpec)',
  );

  /* Teto total de 64 KiB UTF-8 somado (normalizeSpec). */
  const grande = {...PECA_OK, titulo: 'Grande', alternativeMarkdown: 'x', codigo: Array.from({length: 130}, () => 'a'.repeat(512))};
  assert.throws(
    () => peca.montarPayloadPeca(grande),
    (/** @type {any} */ erro) => erro.name === 'ActivityStoreError' && erro.code === 'TOO_BIG'
      && /^A atividade tem \d+ bytes e passa do teto de 65536\.$/.test(erro.message),
    'montarPayloadPeca aplica o teto de 64 KiB (desk/activity-store.cjs:136-138)',
  );

  /* montarPayloadVerPeca inline: normalizeSpec (title/objective com trim, alternativeMarkdown cru). */
  const inline = peca.montarPayloadVerPeca({peca: {...PECA_OK, titulo: '  Busca linear  '}});
  assert.equal(inline.spec.title, 'Busca linear');
  assert.equal(inline.spec.objective, 'Busca linear');
  assert.equal(inline.spec.alternativeMarkdown, '  Busca linear  ',
    'alternativeMarkdown fallback vem de titulo cru e não leva trim (desk/activity-piece.cjs:54; activity-store.cjs:121)');
  const solta = peca.montarPayloadVerPeca({...PECA_OK, titulo: '  Busca linear  '});
  assert.equal(solta.spec.title, 'Busca linear');
  assert.throws(
    () => peca.montarPayloadVerPeca({peca: {...PECA_OK, titulo: undefined}, titulo: undefined}),
    (/** @type {any} */ erro) => erro.code === 'BAD_SPEC'
      && erro.message === 'Atividade: title recebeu undefined; esperado string(1..160).',
    'inline usa os nomes de campo de normalizeSpec (title antes de peca)',
  );

  /* Hash de peça já gravada com título sem espaços nas pontas não muda:
     mesmo JSON canônico/sha256 da fórmula antiga (activity-piece.cjs:24). */
  const antiga = peca.montarPayloadPeca({...PECA_OK, alternativeMarkdown: 'Busca passo a passo'});
  const pecaNormalizada = normalizarPeca(PECA_OK);
  const specAntigo = {
    title: pecaNormalizada.titulo, objective: pecaNormalizada.titulo,
    alternativeMarkdown: 'Busca passo a passo', html: '', css: '', js: '', katex: false, peca: pecaNormalizada,
  };
  const hashAntigo = 'sha256:' + sha256HexTexto(`peca\n${JSON.stringify(specAntigo)}\n`);
  assert.equal(antiga.paramsHash, hashAntigo, 'paramsHash de título sem espaços nas pontas é idêntico ao da 1.5.3');
  assert.equal(JSON.stringify(antiga.spec), JSON.stringify(normalizarSpecAtividade({
    title: PECA_OK.titulo, objective: PECA_OK.titulo,
    alternativeMarkdown: 'Busca passo a passo', peca: PECA_OK,
  })), 'spec do pick é o normalizeSpec canônico (desk/activity-piece.cjs:21)');
});
