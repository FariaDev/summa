// @ts-check
/* Lista de matérias com a matéria descoberta no cofre (item 3 do
   plano-14-abertos; PARIDADE L1079): semente travada `materias-cofre`
   (matéria cadastrada no config + pasta nova `<vault>/Courses/Physics I`
   com `_state.md` sem cadastro), projeção `cofre` no hash, tela
   `materias-cofre` do runner `capturar-par-tela.mjs` (escopo #course-tabs,
   a lista de matérias da barra) e validador. Não abre o app nem toca dados
   reais; os dois lados são montados em pasta temporária. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import * as nucleo from '../scripts/estado-travado/nucleo.mjs';
import {
  INSTANTE_CONGELADO_MS, NOMES_ESTADO_TRAVADO, conferirEstadoTravado, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';

const ESTADO = 'materias-cofre';
const PASTA = 'Physics I';
const ROTULO = 'Física I';
const ESTADO_TEXTO = '---\ncourse: Physics I\n---\n';
const CADASTRADA = 'Estudo (B.1)';
const PLANO_VAZIO = {tasks: [], notes: '', exams: [], examDismissedOn: ''};
const SHA_ESTADO = createHash('sha256').update(ESTADO_TEXTO).digest('hex');
const PASTA_COFRE = 'cofre-sintetico-do-par';

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'materias-cofre-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function ler(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function montar(raiz, lado, tema = 'claro') {
  return montarEstadoTravado(ESTADO, {lado, raiz, tema, instanteMs: INSTANTE_CONGELADO_MS});
}

test('semente materias-cofre: constantes do módulo e preset registrado', () => {
  assert.equal(nucleo.COFRE_PASTA_MATERIA, PASTA, 'constante da pasta nova do cofre');
  assert.equal(nucleo.COFRE_ROTULO_MATERIA, ROTULO, 'rótulo padrão da descoberta (DEFAULT_LABELS)');
  assert.equal(nucleo.COFRE_ESTADO_MATERIA, ESTADO_TEXTO, 'texto sintético do _state.md');
  assert.ok(NOMES_ESTADO_TRAVADO.includes(ESTADO), `esperado ${ESTADO} em NOMES_ESTADO_TRAVADO`);
});

test('semente materias-cofre: cadastrada + pasta nova com _state.md sem cadastro, plano vazio e sem revisão nos dois temas', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const fiel = montar(path.join(base, 'fiel'), 'fiel', tema);
      const porte = montar(path.join(base, 'porte'), 'porte', tema);
      assert.match(fiel.hash, /^[0-9a-f]{64}$/, 'hash sha256 hex');
      assert.equal(fiel.hash, porte.hash, `${tema}: hash fiel x porte`);
      for (const [lado, montado] of /** @type {const} */ ([['fiel', fiel], ['porte', porte]])) {
        const cf = conferirEstadoTravado({nome: ESTADO, lado, raiz: montado.raiz, hashDeclarado: montado.hash});
        assert.equal(cf.ok, true, `${lado} ${tema}: confere (${cf.divergencias.join('; ')})`);
        const config = ler(path.join(montado.raiz, 'config.json'));
        const vault = path.join(montado.raiz, PASTA_COFRE);
        assert.equal(config.vaultPath, vault, `${lado}: vaultPath na pasta final determinística do cofre (sem o sufixo mkdtemp da base)`);
        assert.equal(existsSync(vault), true, `${lado}: pasta do cofre criada dentro da base isolada`);
        assert.deepEqual(config.courses.map((/** @type {any} */ c) => c.id), ['curso-b1'], `${lado}: só a matéria cadastrada no config`);
        const dirCofre = path.join(vault, 'Courses', PASTA);
        assert.equal(existsSync(path.join(dirCofre, '_state.md')), true, `${lado}: Courses/${PASTA}/_state.md semeado`);
        assert.equal(readFileSync(path.join(dirCofre, '_state.md'), 'utf8'), ESTADO_TEXTO, `${lado}: _state.md sintético`);
        const jsonEstado = ler(path.join(montado.raiz, lado === 'fiel' ? 'desk.json' : 'estado.json'));
        assert.equal(jsonEstado.theme, tema === 'escuro' ? 'dark' : 'light', `${lado}: tema`);
        assert.deepEqual(montado.estado.studyPlan, PLANO_VAZIO, `${lado}: plano vazio puro (sem "Plano · agora")`);
        assert.equal(montado.estado.review, null, `${lado}: sem revisão (sem selo "Caderno 1")`);
        assert.equal(montado.estado.reviewSchedule, null, `${lado}: sem agenda de revisão`);
        assert.deepEqual(montado.estado.studyStats, {version: 1, activity: {}, prompts: [], usage: {},
          meta: {createdAt: Math.floor((INSTANTE_CONGELADO_MS - 6 * 24 * 60 * 60 * 1000) / 1000), resetAt: 0, frozen: true,
            timer: {running: true, idle: false, held: false, courseId: 'curso-b1',
              startedAt: INSTANTE_CONGELADO_MS - 120000, seconds: 120, lastSession: null}}},
        `${lado}: study-stats.json vazio congelado, sem estudo/estatística B.7`);
        assert.equal(existsSync(path.join(montado.raiz, lado === 'fiel' ? 'review.json' : 'estudo/review.json')), false, `${lado}: sem review.json`);
        assert.deepEqual(montado.estado.cofre, [{id: PASTA, estado: {caminho: '_state.md', sha256: SHA_ESTADO}}], `${lado}: projeção do cofre`);
        const conversa = ler(path.join(montado.raiz, 'conversations', 'opencode-00000000-0000-4000-8000-000000000001.json'));
        assert.equal(conversa.started, INSTANTE_CONGELADO_MS, `${lado}: conversa no instante congelado`);
      }
    });
  }
});

test('estado/hash: alterar o _state.md da pasta descoberta muda o hash e reprova a conferência; estado sem cofre segue null', () => {
  comBase((base) => {
    const montado = montar(path.join(base, 'fiel'), 'fiel');
    writeFileSync(path.join(montado.raiz, PASTA_COFRE, 'Courses', PASTA, '_state.md'), '# estado alterado\n');
    const conferido = conferirEstadoTravado({nome: ESTADO, lado: 'fiel', raiz: montado.raiz, hashDeclarado: montado.hash});
    assert.equal(conferido.ok, false, 'hash alterado reprova a conferência');
    assert.notEqual(conferido.hash, montado.hash);
    assert.ok(conferido.divergencias.some((d) => d.includes(conferido.hash) && d.includes(montado.hash)),
      `divergência nomeia os dois hashes (${conferido.divergencias.join('; ')})`);
    const semCofreFiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'sem-fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    const semCofrePorte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'sem-porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    assert.equal(semCofreFiel.estado.cofre, null, 'fiel sem Courses: cofre null');
    assert.equal(semCofrePorte.estado.cofre, null, 'porte sem vaultPath: cofre null');
    assert.equal(semCofreFiel.hash, semCofrePorte.hash, 'estado existente segue com o mesmo hash fiel x porte');
  });
});

test('tela materias-cofre: registrada no runner com escopo #course-tabs e mesmo hash nos dois temas', () => {
  const def = TELAS[ESTADO];
  assert.ok(def, `tela ${ESTADO} ausente em scripts/par-telas/index.mjs; esperado definição registrada`);
  assert.ok(NOMES_TELAS.includes(ESTADO), `${ESTADO} em NOMES_TELAS`);
  assert.equal(def.id, ESTADO);
  assert.equal(def.estado, ESTADO);
  assert.equal(def.escopo.descricao, '#course-tabs', 'escopo na lista de matérias da barra');
  assert.equal(typeof def.fiel, 'function');
  assert.ok(Array.isArray(def.porte?.ops), 'porte.ops é array (um lançamento de gestos)');
  assert.ok(!def.porte.ops.includes('moveabs'), 'o runner move o ponteiro para fora no fim');
  assert.equal(typeof def.validar, 'function');
  const opcoes = def.opcoesEstado || {};
  assert.equal(opcoes.pastaCurso, 'curso-b1', 'pasta da matéria cadastrada igual nos dois lados');
  assert.ok(opcoes.bounds && opcoes.bounds.width > 1100,
    `opcoesEstado.bounds=${JSON.stringify(opcoes.bounds ?? null)}; esperado largura > 1100 para o cabeçalho não compactar (header-tabs.mjs:138-147 TABS_COMPACT_MAX=1100)`);
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const fiel = montarEstadoTravado(def.estado, {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE_CONGELADO_MS});
      const porte = montarEstadoTravado(def.estado, {...opcoes, lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE_CONGELADO_MS});
      assert.equal(fiel.hash, porte.hash, `${tema}: hash fiel x porte pela tela`);
      assert.equal(conferirEstadoTravado({nome: def.estado, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash}).ok, true, `${tema}: fiel confere`);
      assert.equal(conferirEstadoTravado({nome: def.estado, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash}).ok, true, `${tema}: porte confere`);
      assert.deepEqual(ler(path.join(fiel.raiz, 'desk.json')).bounds, opcoes.bounds, `${tema}: bounds gravados no desk.json do fiel`);
      assert.deepEqual(ler(path.join(porte.raiz, 'janela-limites.json')), opcoes.bounds, `${tema}: bounds gravados em janela-limites.json do porte`);
    });
  }
});

test('validador materias-cofre: aceita a lista com a descoberta e recusa ausências/selo nomeando recebido e esperado', () => {
  const def = TELAS[ESTADO];
  assert.ok(def, 'tela materias-cofre ausente');
  const prefixo = 'body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(2)';
  const SEM_ITENS = 'Abrir o Caderno de revisão';
  const aba = (indice, texto, attrs = {role: 'tab'}) => ({
    caminho: `${prefixo}>button:nth-of-type(${indice})`, tag: 'button', texto, attrs,
  });
  const linhas = [
    {caminho: prefixo, tag: 'div', texto: '', attrs: {id: 'course-tabs', role: 'tablist', 'aria-label': 'Matérias'}},
    aba(1, 'Livre'),
    aba(2, ROTULO),
    aba(3, CADASTRADA),
    aba(4, 'Caderno', {id: 'review-tab', role: 'tab', 'aria-label': SEM_ITENS, title: SEM_ITENS}),
  ];
  def.validar(linhas, {lado: 'fiel'});
  def.validar(linhas, {lado: 'porte'});
  assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
  const semDescoberta = linhas.filter((linha) => linha.texto !== ROTULO);
  assert.throws(() => def.validar(semDescoberta, {lado: 'fiel'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.ok(erro.message.includes(ROTULO), `nomeia ${ROTULO}: ${erro.message}`);
    return true;
  });
  const comSelo = [
    ...linhas.map((linha) => (linha.attrs?.id === 'review-tab'
      ? {...linha, attrs: {...linha.attrs, 'aria-label': 'Abrir o Caderno de revisão — 1 item', title: 'Abrir o Caderno de revisão — 1 item'}}
      : linha)),
    {caminho: `${prefixo}>button:nth-of-type(4)>span:nth-of-type(1)`, tag: 'span', texto: '1', attrs: {id: 'review-count'}},
  ];
  assert.throws(() => def.validar(comSelo, {lado: 'porte'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /Caderno 1/);
    return true;
  });
  const rotuloComItens = linhas.map((linha) => (linha.attrs?.id === 'review-tab'
    ? {...linha, attrs: {...linha.attrs, title: 'Abrir o Caderno de revisão — 2 itens'}}
    : linha));
  assert.throws(() => def.validar(rotuloComItens, {lado: 'fiel'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /Caderno 1/);
    return true;
  });
  const semLista = linhas.map((linha) => (linha.attrs?.role === 'tablist' ? {...linha, attrs: {...linha.attrs, 'aria-label': 'Outra'}} : linha));
  assert.throws(() => def.validar(semLista, {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
});
