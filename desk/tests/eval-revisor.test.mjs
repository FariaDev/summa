import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildPrompt, loadSkillCorpo, matchExpected, normalizeFold, parseArgs,
  parseReviewOutput, runEval, scoreRound, skillBodyOf, summarize,
} from '../scripts/eval-revisor.mts';
import {createFakeOpencodeRun} from './fake-opencode-run.mjs';

/* O eval roda só pelo OpenCode (#547): o placar (casamento por arquivo+tema e
   contagem) é a peça que decide se a skill entra, então ele é testado com o
   fake nomeado do `opencode run` — nenhum modelo real nestes testes. */

const DESK = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(DESK, '..');
const CASOS = JSON.parse(fs.readFileSync(path.join(DESK, 'scripts', 'eval-revisor-casos.json'), 'utf8')).casos;
const SKILL = path.join(REPO, '.agents', 'skills', 'revisor-summa', 'SKILL.md');

const caso530 = CASOS.find((c) => c.pr === 530);
const esperadoTela = caso530.esperados.find((e) => e.id === 'conjunto-tela-incompleto');

function achado(overrides = {}) {
  return {arquivo: 'x.mjs', tema: '', cenario: '', linha: null, ...overrides};
}

test('normalizeFold tira acento e caixa; matchExpected exige arquivo E tema', () => {
  assert.equal(normalizeFold('  Catálogo  PARCIAL '), 'catalogo parcial');
  assert.equal(matchExpected(achado({arquivo: 'desk/scripts/visual-evidence.mts', tema: 'o grafo do renderer não entra'}), esperadoTela), true);
  assert.equal(matchExpected(achado({arquivo: 'desk/scripts/visual-evidence.mts', tema: 'variável mal nomeada'}), esperadoTela), false, 'arquivo sozinho não basta');
  assert.equal(matchExpected(achado({arquivo: 'desk/src/chat/chat.mjs', tema: 'o grafo do renderer não entra'}), esperadoTela), false, 'tema sozinho não basta');
  assert.equal(matchExpected(achado({arquivo: 'visual-evidence.mts', tema: 'renderer.mjs fica de fora'}), esperadoTela), false, 'nome pelado não casa sufixo (#683)');
  assert.equal(matchExpected(achado({arquivo: 'scripts/visual-evidence.mts', tema: 'renderer.mjs fica de fora'}), esperadoTela), true, 'sufixo com caminho casa');
  assert.equal(matchExpected(achado({arquivo: 'desk/scripts/visual-evidence.mts', tema: 'variável mal nomeada', cenario: 'menciona renderer de passagem'}), esperadoTela), false, 'busca só no cenário não conta (#683)');
});

test('scoreRound casa um achado por esperado e conta o resto como falso', () => {
  const casa = achado({arquivo: 'desk/scripts/visual-evidence.mts', tema: 'renderer.mjs e os ícones ficam fora do conjunto de tela'});
  const repete = achado({arquivo: 'desk/scripts/visual-evidence.mts', tema: 'de novo: renderer.mjs fora'});
  const falso = achado({arquivo: 'desk/scripts/visual-evidence.mts', tema: 'erro de digitação no comentário'});
  const placar = scoreRound([casa, repete, falso], caso530.esperados);
  assert.deepEqual(placar.encontrados, ['conjunto-tela-incompleto']);
  assert.equal(placar.encontradosN, 1);
  assert.equal(placar.falsos, 2);
  assert.equal(placar.falsosAchados.length, 2);
});

test('parseReviewOutput lê os eventos text do opencode run --format json', () => {
  const evento = (text) => JSON.stringify({type: 'text', part: {type: 'text', text}});
  const saida = [
    JSON.stringify({type: 'step_start', part: {type: 'step-start'}}),
    evento('{"veredito":"DEVOLVER","achados":[{"arquivo":"desk/a.mjs","linha":3,"tema":"quebra","cenario":"x -> y"}]}'),
    JSON.stringify({type: 'step_finish', part: {type: 'step-finish'}}),
  ].join('\n');
  const lido = parseReviewOutput(saida);
  assert.equal(lido.veredito, 'DEVOLVER');
  assert.equal(lido.achados.length, 1);
  assert.equal(lido.achados[0].arquivo, 'desk/a.mjs');
  assert.equal(lido.achados[0].linha, 3);
  assert.equal(parseReviewOutput('antes {"veredito":"MESCLAR","achados":[]} depois').veredito, 'MESCLAR');
  assert.deepEqual(parseReviewOutput('sem json nenhum').achados, []);
});

test('buildPrompt: a skill entra só no braço com-skill; o enunciado é o mesmo', () => {
  const sem = buildPrompt({caso: caso530, braco: 'sem-skill', skillCorpo: 'AAA-SKILL'});
  const com = buildPrompt({caso: caso530, braco: 'com-skill', skillCorpo: 'AAA-SKILL'});
  assert.equal(sem.includes('AAA-SKILL'), false);
  assert.equal(com.includes('AAA-SKILL'), true);
  assert.ok(com.startsWith(sem), 'o braço com-skill é o enunciado base mais a skill');
  assert.ok(sem.includes('EVAL-DIFF.patch'));
  assert.ok(sem.includes('node --test --test-concurrency=2'));
  assert.ok(sem.includes('npm run ui') === false || sem.includes('nada de'), 'sem Electron no enunciado');
});

test('skillBodyOf e loadSkillCorpo: frontmatter sai, arquivo presente carrega', () => {
  assert.equal(skillBodyOf('---\nname: x\ndescription: y\n---\n\nCORPO\n'), 'CORPO');
  /* A skill saiu do repo (o eval da #547 não mostrou ganho claro); o corpo
     entra pelo arquivo que existir — aqui, um temporário do teste. */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-skill-'));
  try {
    const arquivo = path.join(dir, 'SKILL.md');
    fs.writeFileSync(arquivo, '---\nname: revisor-summa\ndescription: x\n---\n\ninstrumento, preciso, discreto (ADR 0003)\n');
    assert.ok(loadSkillCorpo(arquivo, ['com-skill']).includes('ADR 0003'));
    assert.equal(loadSkillCorpo(arquivo, ['sem-skill']), '');
    assert.throws(() => loadSkillCorpo(path.join(dir, 'nao-existe.md'), ['com-skill']), /skill não encontrada/);
    assert.equal(fs.existsSync(SKILL), false, 'sem ganho claro no eval, a skill não mora no repo');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('casos versionados: as seis PRs, shas de 40 hex, esperados completos', () => {
  assert.deepEqual(CASOS.map((c) => c.pr), [523, 530, 531, 539, 542, 543]);
  for (const caso of CASOS) {
    assert.match(caso.base, /^[0-9a-f]{40}$/, `base da PR #${caso.pr}`);
    assert.match(caso.head, /^[0-9a-f]{40}$/, `head da PR #${caso.pr}`);
    assert.ok(caso.esperados.length >= 3, `PR #${caso.pr} com poucos esperados`);
    const ids = new Set();
    for (const esperado of caso.esperados) {
      assert.ok(esperado.id && !ids.has(esperado.id), `id repetido/ausente na PR #${caso.pr}`);
      ids.add(esperado.id);
      assert.ok(esperado.arquivos.length > 0 && esperado.buscas.length > 0, `${esperado.id} sem arquivo/busca`);
      assert.ok(caso.head !== caso.base, 'head igual à base');
    }
  }
});

test('parseArgs: padrão do eval e teto de concorrência em 2', () => {
  const padrao = parseArgs([]);
  assert.equal(padrao.model, 'opencode/muse-ember-1.1-free#max');
  assert.equal(padrao.rodadas, 3);
  assert.equal(padrao.concurrency, 2);
  assert.deepEqual(padrao.bracos, ['sem-skill', 'com-skill']);
  assert.equal(parseArgs(['--concurrency', '9']).concurrency, 2);
  assert.deepEqual(parseArgs(['--casos', '530,542']).casos, [530, 542]);
});

test('runEval com o fake: snapshot por rodada, braços separados, no máximo 2 ao mesmo tempo', async () => {
  const resposta = JSON.stringify({veredito: 'DEVOLVER', achados: [
    {arquivo: 'desk/scripts/visual-evidence.mts', tema: 'renderer.mjs fora do conjunto de tela', cenario: 'muda renderer -> passa sem evidencia'},
    {arquivo: 'desk/scripts/visual-evidence.mts', tema: 'comentario com erro de digitacao', cenario: 'cosmetico'},
  ]});
  const fake = createFakeOpencodeRun({respostas: Array(6).fill(resposta), atrasoMs: 15});
  const preparados = [];
  const preparar = (caso, dest) => {
    preparados.push(dest);
    fs.writeFileSync(path.join(dest, 'EVAL-DIFF.patch'), `diff da PR #${caso.pr}`);
  };
  const placares = await runEval({
    casos: [caso530], bracos: ['sem-skill', 'com-skill'], rodadas: 3,
    model: 'modelo-falso', skillCorpo: 'AAA-SKILL', runner: fake.runner,
    preparar, concurrency: 2,
  });
  assert.equal(placares.length, 6);
  assert.equal(fake.chamadas.length, 6);
  assert.equal(fake.chamadas.filter((c) => c.comSkill).length, 3);
  assert.ok(preparados.every((dest) => !fs.existsSync(dest)), 'snapshots apagados ao fim');
  assert.ok(preparados.every((dest) => dest.startsWith(os.tmpdir())), 'snapshots em pasta temporária');
  assert.ok(fake.picoDeConcorrencia() <= 2, `pico de concorrência ${fake.picoDeConcorrencia()}`);
  for (const placar of placares) {
    assert.equal(placar.encontradosN, 1);
    assert.deepEqual(placar.encontrados, ['conjunto-tela-incompleto']);
    assert.equal(placar.falsos, 1);
    assert.equal(placar.erro, '');
  }
  const totais = summarize(placares);
  assert.deepEqual(totais.map((t) => [t.braco, t.encontrados, t.falsos]), [['com-skill', 3, 3], ['sem-skill', 3, 3]]);
  assert.ok(totais.every((t) => t.esperadosRodada === 18), 'possíveis somam os esperados de todas as rodadas do braço (6 x 3)');
});
