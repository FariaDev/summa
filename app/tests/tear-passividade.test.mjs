// @ts-check
/* B.11 fatia 18 (tear, área e): propriedades PBT dos fatos async de
   passividade (`criarPassividade`, casca-real/passividade-shim.mjs).
   O `mtime` atravessa um stat assíncrono (`mtimeXopp`); duas chamadas em
   voo não podem trocar valores entre si nem ler o estado uma da outra —
   cada chamada responde com o estado que leu ao começar e com o mtime do
   seu próprio caminho, qualquer que seja a ordem de resolução. A
   dispensa só vale no escopo que exibiu o aviso. */
import assert from 'node:assert/strict';

import {gen, property} from '@anomaly/tear/pbt';
import {propTest} from '@anomaly/tear/pbt/node';

import {criarPassividade, diaCivilLocal, registrarDispensacao} from '../casca-real/passividade-shim.mjs';

const AGORA = Date.parse('2026-12-18T12:00:00-03:00');
const HOJE = diaCivilLocal(AGORA);

/** @param {unknown} dispensacoes @param {string} xopp */
function estadoBase(dispensacoes, xopp) {
  return {
    avisoDesligado: false, contextoDesligado: false, titulo: 'Lista 1',
    xopp, cursoId: 'curso-b1', sessao: 's1', dispensacoes,
  };
}

/** @param {(xopp: string) => unknown} mtimeXopp @param {() => unknown} estado */
function montar(mtimeXopp, estado) {
  /** @type {Array<Record<string, {day: number, raised: boolean}>>} */
  const gravacoes = [];
  const passividade = criarPassividade({
    tutorLigado: () => true,
    estado: /** @type {any} */ (estado),
    mtimeXopp: /** @type {any} */ (mtimeXopp),
    agora: () => AGORA,
    gravarDispensacoes: async (dispensacoes) => { gravacoes.push(dispensacoes); },
  });
  return {passividade, gravacoes};
}

/** O limite sequencial (controle diferencial): uma chamada só, sem voo. */
async function limiteSequencial(dispensacoes, redo) {
  const {passividade} = montar(async () => 1000, () => estadoBase(dispensacoes, '/curso/caderno.xopp'));
  const fatos = await passividade.fatosPassividade(redo);
  assert.ok(fatos, 'controle sequencial devolve fatos');
  return fatos.limit;
}

/** Uma dispensa gerada por deslocamento do dia corrente. */
const dispensaGerada = gen.record({
  offset: gen.int({min: 0, max: 40}),
  raised: gen.bool(),
  presente: gen.bool(),
});

propTest(
  'passividade: mtimes em voo resolvendo fora de ordem não se cruzam',
  property(
    dispensaGerada, dispensaGerada,
    gen.int({min: 0, max: 100000}), gen.int({min: 0, max: 100000}),
    gen.bool(),
    async (dispA, dispB, mtimeA, mtimeB, bPrimeiro) => {
      const dispensacoesA = dispA.presente ? {exercise: {day: HOJE - dispA.offset, raised: dispA.raised}} : {};
      const dispensacoesB = dispB.presente ? {reviewRedo: {day: HOJE - dispB.offset, raised: dispB.raised}} : {};
      /** @type {(valor: number) => void} */
      let resolverA = () => {};
      let resolverB = () => {};
      const promessaA = new Promise((res) => { resolverA = res; });
      const promessaB = new Promise((res) => { resolverB = res; });
      let estadoAtual = estadoBase(dispensacoesA, '/curso/a.xopp');
      const {passividade} = montar(
        (xopp) => (xopp === '/curso/a.xopp' ? promessaA : promessaB),
        () => estadoAtual,
      );
      const chamada1 = passividade.fatosPassividade(false);
      estadoAtual = estadoBase(dispensacoesB, '/curso/b.xopp');
      const chamada2 = passividade.fatosPassividade(true);
      if (bPrimeiro) { resolverB(mtimeB); resolverA(mtimeA); } else { resolverA(mtimeA); resolverB(mtimeB); }
      const [fatos1, fatos2] = await Promise.all([chamada1, chamada2]);
      assert.equal(fatos1?.mtime, mtimeA, 'a primeira chamada fica com o seu mtime');
      assert.equal(fatos2?.mtime, mtimeB, 'a segunda chamada fica com o seu mtime');
      assert.equal(fatos1?.limit, await limiteSequencial(dispensacoesA, false), 'limite da primeira = sequencial');
      assert.equal(fatos2?.limit, await limiteSequencial(dispensacoesB, true), 'limite da segunda = sequencial');
    },
  ),
);

propTest(
  'passividade: só número finito vira mtime; o resto vira null',
  property(
    gen.oneOf(
      gen.int({min: -1000, max: 2000000000000}),
      gen.constantFrom(null, undefined, Number.NaN, Number.POSITIVE_INFINITY, 'abc', true, {}),
    ),
    async (bruto) => {
      const {passividade} = montar(async () => bruto, () => estadoBase({}, '/curso/caderno.xopp'));
      const fatos = await passividade.fatosPassividade(false);
      const esperado = typeof bruto === 'number' && Number.isFinite(bruto) ? bruto : null;
      assert.equal(fatos?.mtime, esperado, `mtime bruto=${String(bruto)}`);
      assert.equal(fatos?.limit, 4, 'sem dispensa o limite é 4');
    },
  ),
);

propTest(
  'passividade: dispensa fora do escopo recusa sem gravar',
  property(
    gen.oneOf(
      gen.record({
        courseId: gen.constantFrom('curso-b1', 'outro-curso'),
        session: gen.constantFrom('s1', 'outra-sessao'),
        redo: gen.bool(),
      }),
      gen.constantFrom(null, 'texto', 42),
    ),
    async (payload) => {
      const {passividade, gravacoes} = montar(async () => 1000, () => estadoBase({}, '/curso/caderno.xopp'));
      const resultado = await passividade.dispensarPassividade(payload);
      const escopoConfere = payload !== null && typeof payload === 'object'
        && payload.courseId === 'curso-b1' && payload.session === 's1';
      assert.equal(resultado.ok, escopoConfere, `payload=${JSON.stringify(payload)}`);
      assert.equal(gravacoes.length, escopoConfere ? 1 : 0, 'grava só quando aceita');
      if (escopoConfere) {
        const chave = payload.redo === true ? 'reviewRedo' : 'exercise';
        assert.deepEqual(resultado.dispensacoes?.[chave], {day: HOJE, raised: false}, 'dispensa nova nasce no dia');
      }
    },
  ),
);

propTest(
  'passividade: registrar duas vezes no dia eleva o raised do contexto',
  property(dispensaGerada, gen.bool(), (dispensa, redo) => {
    const chave = redo ? 'reviewRedo' : 'exercise';
    /** @type {Record<string, {day: number, raised: boolean}>} */
    const inicial = dispensa.presente ? {[chave]: {day: HOJE - dispensa.offset, raised: dispensa.raised}} : {};
    const uma = registrarDispensacao(inicial, HOJE, redo);
    const duas = registrarDispensacao(uma, HOJE, redo);
    assert.equal(duas[chave]?.raised, true, 'o segundo registro no dia cai na janela de 14 dias');
    assert.equal(duas[chave]?.day, HOJE, 'o dia registrado é o corrente');
  }),
);
