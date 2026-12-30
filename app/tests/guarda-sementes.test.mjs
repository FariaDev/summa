// @ts-check
/* Comportamento do check da CI contra semente fora do módulo travado
   (`scripts/guarda-sementes.mjs`, ligado no `npm run check`): arquivo
   temporário com semente fora do módulo falha nomeando arquivo:linha,
   símbolo e a saída (mover ao módulo travado ou justificar na allowlist);
   a mesma função no módulo travado ou na allowlist passa; árvore atual
   passa com a allowlist. Teto: allowlist com chave fora da referência
   versionada falha nomeando a chave e o formato `caminho::simbolo`;
   remover entrada da allowlist passa mesmo com a referência retendo a
   linha; referência que ganha linha em relação a
   `origin/main` falha quando o ref existe; caminho com `\`
   e CRLF dá o mesmo resultado. Fixtures em pasta temporária: nada toca
   dado real. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GUARDA = path.join(RAIZ, 'scripts', 'guarda-sementes.mjs');
const REFERENCIA = 'scripts/guarda-sementes-referencia.txt';

/** @param {Record<string, string>} conteudos relativos à raiz temporária @returns {string} */
function cenario(conteudos) {
  const raiz = mkdtempSync(path.join(tmpdir(), 'guarda-sementes-'));
  const arquivos = {[REFERENCIA]: '', ...conteudos};
  for (const [relativo, texto] of Object.entries(arquivos)) {
    const abs = path.join(raiz, ...relativo.split('/'));
    mkdirSync(path.dirname(abs), {recursive: true});
    writeFileSync(abs, texto);
  }
  return raiz;
}

/** @param {string} raiz */
function rodar(raiz) {
  return spawnSync(process.execPath, [GUARDA, raiz], {encoding: 'utf8'});
}

/** @param {string} raiz @param {(r: import('node:child_process').SpawnSyncReturns<string>) => void} conferir */
function comCenario(raiz, conferir) {
  try {
    conferir(rodar(raiz));
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
}

/** @param {string} cwd @param {string[]} args */
function git(cwd, args) {
  const r = spawnSync('git', args, {cwd, encoding: 'utf8'});
  assert.equal(r.status, 0, `git ${args.join(' ')} falhou: ${r.stderr}`);
}

const PLANTAR = [
  "import {writeFileSync} from 'node:fs';",
  'export function plantarEstado(dir) {',
  "  writeFileSync(`${dir}/review.json`, '{}\\n');",
  '}',
  '',
].join('\n');

const ALLOWLIST = JSON.stringify({versao: 1, entradas: [
  {caminho: 'scripts/plantar.mjs', simbolo: 'plantarEstado', motivo: 'teste de allowlist', dono: 'harness'},
]});

const ALLOWLIST_BARRA = JSON.stringify({versao: 1, entradas: [
  {caminho: 'scripts\\plantar.mjs', simbolo: 'plantarEstado', motivo: 'teste de allowlist', dono: 'harness'},
]});

test('guarda-sementes: escrita de review.json fora do módulo falha nomeando arquivo:linha, símbolo e a saída', () => {
  const raiz = cenario({'scripts/plantar.mjs': PLANTAR});
  comCenario(raiz, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts[/\\]plantar\.mjs:2: plantarEstado é semente \(escrita de review\.json\)/);
    assert.match(r.stderr, /mova ao módulo travado ou justifique em scripts\/guarda-sementes-allowlist\.json/);
  });
});

test('guarda-sementes: nome de semente sem escrita e escrita com studyPlan em desk.json também falham', () => {
  const raiz = cenario({
    'scripts/nome.mjs': 'export function semearMesa() { return 1; }\n',
    'scripts/plano.mjs': [
      "import {writeFileSync} from 'node:fs';",
      'export function montar(dir) {',
      "  const desk = {studyPlan: {tasks: [], notes: '', exams: [], examDismissedOn: ''}};",
      "  writeFileSync(`${dir}/desk.json`, JSON.stringify(desk));",
      '}',
      '',
    ].join('\n'),
  });
  comCenario(raiz, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts[/\\]nome\.mjs:1: semearMesa é semente \(nome de semente\)/);
    assert.match(r.stderr, /scripts[/\\]plano\.mjs:2: montar é semente \(escrita de desk\/estado com studyPlan\)/);
  });
});

test('guarda-sementes: mesma semente dentro de scripts/semente-estado-travado.mjs passa', () => {
  const raiz = cenario({'scripts/semente-estado-travado.mjs': PLANTAR});
  comCenario(raiz, (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /guarda-sementes: ok/);
  });
});

test('guarda-sementes: mesma semente fora do módulo com entrada completa na allowlist e na referência passa', () => {
  const raiz = cenario({
    'scripts/plantar.mjs': PLANTAR,
    'scripts/guarda-sementes-allowlist.json': ALLOWLIST,
    [REFERENCIA]: 'scripts/plantar.mjs::plantarEstado\n',
  });
  comCenario(raiz, (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 entrada\(s\) na allowlist conferem/);
  });
});

test('guarda-sementes: entrada da allowlist com chave fora da referência falha nomeando a chave e o formato', () => {
  const raiz = cenario({
    'scripts/plantar.mjs': PLANTAR,
    'scripts/guarda-sementes-allowlist.json': ALLOWLIST,
    [REFERENCIA]: 'scripts/outra.mjs::outraSemente\n',
  });
  comCenario(raiz, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /allowlist entradas\[0\]: chave "scripts\/plantar\.mjs::plantarEstado" fora da referência scripts\/guarda-sementes-referencia\.txt/);
    assert.match(r.stderr, /esperado chave no formato caminho::simbolo/);
    assert.match(r.stderr, /Entrada nova exige editar explicitamente scripts\/guarda-sementes-referencia\.txt/);
    assert.match(r.stderr, /1 erro\(s\) de allowlist/);
  });
});

test('guarda-sementes: remover entrada da allowlist passa mesmo com a referência retendo a linha', () => {
  const raiz = cenario({
    'scripts/semente-estado-travado.mjs': PLANTAR,
    'scripts/guarda-sementes-allowlist.json': JSON.stringify({versao: 1, entradas: []}),
    [REFERENCIA]: 'scripts/plantar.mjs::plantarEstado\n',
  });
  comCenario(raiz, (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /0 entrada\(s\) na allowlist conferem/);
  });
});

test('guarda-sementes: caminho com barra invertida e CRLF dá o mesmo resultado', () => {
  const normal = cenario({
    'scripts/plantar.mjs': PLANTAR,
    'scripts/guarda-sementes-allowlist.json': `${ALLOWLIST}\n`,
    [REFERENCIA]: 'scripts/plantar.mjs::plantarEstado\n',
  });
  const variante = cenario({
    'scripts/plantar.mjs': PLANTAR.replace(/\n/g, '\r\n'),
    'scripts/guarda-sementes-allowlist.json': `${ALLOWLIST_BARRA}\r\n`,
    [REFERENCIA]: '# referência\r\nscripts\\plantar.mjs::plantarEstado\r\n',
  });
  const rNormal = rodar(normal);
  rmSync(normal, {recursive: true, force: true});
  comCenario(variante, (rVariante) => {
    assert.equal(rNormal.status, 0, rNormal.stderr);
    assert.equal(rVariante.status, rNormal.status);
    assert.equal(rVariante.stdout, rNormal.stdout);
    assert.match(rVariante.stdout, /1 entrada\(s\) na allowlist conferem/);
  });
  comCenario(cenario({'scripts/plantar.mjs': PLANTAR.replace(/\n/g, '\r\n')}), (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts\/plantar\.mjs:2: plantarEstado é semente \(escrita de review\.json\)/);
  });
});

test('guarda-sementes: referência que ganha linha em relação a origin/main falha; remover linha passa; sem o ref pula', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'guarda-sementes-git-'));
  try {
    git(raiz, ['init', '-q']);
    git(raiz, ['config', 'user.email', 'guarda@teste.local']);
    git(raiz, ['config', 'user.name', 'Guarda Teste']);
    git(raiz, ['config', 'commit.gpgsign', 'false']);
    git(raiz, ['config', 'core.autocrlf', 'false']);
    mkdirSync(path.join(raiz, 'scripts'), {recursive: true});
    const arquivoRef = path.join(raiz, 'scripts', 'guarda-sementes-referencia.txt');
    writeFileSync(arquivoRef, 'scripts/a.mjs::semearA\nscripts/b.mjs::semearB\n');
    writeFileSync(path.join(raiz, 'scripts', 'guarda-sementes-allowlist.json'), JSON.stringify({versao: 1, entradas: []}));
    git(raiz, ['add', '.']);
    git(raiz, ['commit', '-q', '-m', 'base da referencia']);
    git(raiz, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

    writeFileSync(arquivoRef, 'scripts/a.mjs::semearA\nscripts/b.mjs::semearB\nscripts/c.mjs::semearC\n');
    const cresceu = rodar(raiz);
    assert.equal(cresceu.status, 1);
    assert.match(cresceu.stderr, /referência ganhou linha "scripts\/c\.mjs::semearC" em relação a origin\/main/);
    assert.match(cresceu.stderr, /formato caminho::simbolo/);

    writeFileSync(arquivoRef, 'scripts/a.mjs::semearA\n');
    const encolheu = rodar(raiz);
    assert.equal(encolheu.status, 0, encolheu.stderr);

    git(raiz, ['update-ref', '-d', 'refs/remotes/origin/main']);
    writeFileSync(arquivoRef, 'scripts/a.mjs::semearA\nscripts/c.mjs::semearC\n');
    const semRef = rodar(raiz);
    assert.equal(semRef.status, 0, semRef.stderr);
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('guarda-sementes: allowlist com campo vazio e entrada órfã falham nomeando o problema', () => {
  const semDono = JSON.stringify({versao: 1, entradas: [
    {caminho: 'scripts/plantar.mjs', simbolo: 'plantarEstado', motivo: 'x', dono: ''},
  ]});
  comCenario(cenario({'scripts/plantar.mjs': PLANTAR, 'scripts/guarda-sementes-allowlist.json': semDono}), (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /entradas\[0\]: campo\(s\) vazio\(s\) ou ausente\(s\): dono/);
  });
  comCenario(cenario({
    'scripts/guarda-sementes-allowlist.json': ALLOWLIST,
    [REFERENCIA]: 'scripts/plantar.mjs::plantarEstado\n',
  }), (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /entrada órfã scripts\/plantar\.mjs plantarEstado/);
  });
});

test('guarda-sementes: bloco inline no nível do módulo e fn de semente no Rust falham', () => {
  const raiz = cenario({
    'scripts/inline.mjs': [
      "import {writeFileSync} from 'node:fs';",
      "writeFileSync('/tmp/x/study-stats.json', '{}');",
      '',
    ].join('\n'),
    'src-tauri/src/seed.rs': 'pub fn semear_estado() { let _ = 1; }\n',
  });
  comCenario(raiz, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts[/\\]inline\.mjs:2: \(nível do módulo\) é semente \(escrita de study-stats\.json\)/);
    assert.match(r.stderr, /src-tauri[/\\]src[/\\]seed\.rs:1: semear_estado é semente \(nome de semente\)/);
  });
});

test('guarda-sementes: árvore atual passa com a allowlist e a referência versionadas', () => {
  const r = spawnSync(process.execPath, [GUARDA], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /guarda-sementes: ok — nenhuma semente fora de scripts\/semente-estado-travado\.mjs/);
});

const MODULO_TXT = 'scripts/estado-travado/MODULO.txt';
const NUCLEO_MODULO = 'scripts/estado-travado/nucleo.mjs';

test('guarda-sementes: arquivo no diretório do módulo fora de MODULO.txt falha nomeando recebido e esperado', () => {
  const raiz = cenario({
    [NUCLEO_MODULO]: PLANTAR,
    'scripts/estado-travado/presets-extra.mjs': 'export const extra = 1;\n',
    [MODULO_TXT]: `${NUCLEO_MODULO}\n`,
  });
  comCenario(raiz, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts\/estado-travado\/presets-extra\.mjs: arquivo no diretório do módulo fora da lista scripts\/estado-travado\/MODULO\.txt/);
    assert.match(r.stderr, /recebido scripts\/estado-travado\/presets-extra\.mjs/);
    assert.match(r.stderr, /esperado um caminho listado em scripts\/estado-travado\/MODULO\.txt/);
  });
});

test('guarda-sementes: remoção de arquivo do módulo passa quando a lista também encolhe; listado ausente falha', () => {
  const dois = cenario({
    [NUCLEO_MODULO]: PLANTAR,
    'scripts/estado-travado/presets-extra.mjs': PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\nscripts/estado-travado/presets-extra.mjs\n`,
  });
  comCenario(dois, (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /2 declarações no módulo travado/);
  });
  const removido = cenario({
    [NUCLEO_MODULO]: PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\n`,
  });
  comCenario(removido, (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 declarações no módulo travado/);
  });
  const ausente = cenario({
    [NUCLEO_MODULO]: PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\nscripts/estado-travado/presets-ausente.mjs\n`,
  });
  comCenario(ausente, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts\/estado-travado\/presets-ausente\.mjs: listado em scripts\/estado-travado\/MODULO\.txt mas ausente; recebido ausente; esperado arquivo existente/);
  });
});

test('guarda-sementes: crescimento do diretório do módulo sem editar MODULO.txt falha; com edição explícita da lista passa', () => {
  const semEdicao = cenario({
    [NUCLEO_MODULO]: PLANTAR,
    'scripts/estado-travado/presets-novo.mjs': PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\n`,
  });
  comCenario(semEdicao, (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /scripts\/estado-travado\/presets-novo\.mjs: arquivo no diretório do módulo fora da lista scripts\/estado-travado\/MODULO\.txt/);
    assert.match(r.stderr, /esperado um caminho listado em scripts\/estado-travado\/MODULO\.txt/);
  });
  const comEdicao = cenario({
    [NUCLEO_MODULO]: PLANTAR,
    'scripts/estado-travado/presets-novo.mjs': PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\nscripts/estado-travado/presets-novo.mjs\n`,
  });
  comCenario(comEdicao, (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /2 declarações no módulo travado/);
  });
});

test('guarda-sementes: MODULO.txt com linha fora do diretório, duplicada ou malformada falha nomeando recebido e esperado', () => {
  comCenario(cenario({
    [NUCLEO_MODULO]: PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\nscripts/fora.mjs\n`,
  }), (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /MODULO\.txt:2: linha inválida "scripts\/fora\.mjs"; esperado caminho de arquivo do módulo em scripts\/estado-travado\//);
  });
  comCenario(cenario({
    [NUCLEO_MODULO]: PLANTAR,
    [MODULO_TXT]: `${NUCLEO_MODULO}\n${NUCLEO_MODULO}\n`,
  }), (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /MODULO\.txt:2: caminho duplicado "scripts\/estado-travado\/nucleo\.mjs"; esperado uma linha por arquivo/);
  });
  comCenario(cenario({
    [NUCLEO_MODULO]: PLANTAR,
    'scripts/estado-travado/presets-x.mjs': 'export const x = 1;\n',
    [MODULO_TXT]: '',
  }), (r) => {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /arquivo no diretório do módulo fora da lista/);
  });
});

test('guarda-sementes: MODULO.txt que ganha linha em relação a origin/main falha nomeando recebido e formato; remover passa; sem o ref pula', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'guarda-sementes-modulo-git-'));
  try {
    git(raiz, ['init', '-q']);
    git(raiz, ['config', 'user.email', 'guarda@teste.local']);
    git(raiz, ['config', 'user.name', 'Guarda Teste']);
    git(raiz, ['config', 'commit.gpgsign', 'false']);
    git(raiz, ['config', 'core.autocrlf', 'false']);
    const lista = path.join(raiz, ...MODULO_TXT.split('/'));
    const nucleo = path.join(raiz, ...NUCLEO_MODULO.split('/'));
    const novo = path.join(raiz, 'scripts', 'estado-travado', 'presets-novo.mjs');
    mkdirSync(path.dirname(lista), {recursive: true});
    mkdirSync(path.dirname(nucleo), {recursive: true});
    writeFileSync(nucleo, PLANTAR);
    writeFileSync(lista, `${NUCLEO_MODULO}\n`);
    writeFileSync(path.join(raiz, 'scripts', 'guarda-sementes-allowlist.json'), JSON.stringify({versao: 1, entradas: []}));
    writeFileSync(path.join(raiz, REFERENCIA), '');
    git(raiz, ['add', '.']);
    git(raiz, ['commit', '-q', '-m', 'base da lista do modulo']);
    git(raiz, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

    writeFileSync(novo, PLANTAR);
    writeFileSync(lista, `${NUCLEO_MODULO}\nscripts/estado-travado/presets-novo.mjs\n`);
    const cresceu = rodar(raiz);
    assert.equal(cresceu.status, 1);
    assert.match(cresceu.stderr, /MODULO\.txt: lista do módulo ganhou linha "scripts\/estado-travado\/presets-novo\.mjs" em relação a origin\/main/);
    assert.match(cresceu.stderr, /recebido scripts\/estado-travado\/presets-novo\.mjs/);
    assert.match(cresceu.stderr, /formato scripts\/estado-travado\/<arquivo>/);

    writeFileSync(lista, `${NUCLEO_MODULO}\n`);
    rmSync(novo);
    const removeu = rodar(raiz);
    assert.equal(removeu.status, 0, removeu.stderr);

    git(raiz, ['update-ref', '-d', 'refs/remotes/origin/main']);
    writeFileSync(novo, PLANTAR);
    writeFileSync(lista, `${NUCLEO_MODULO}\nscripts/estado-travado/presets-novo.mjs\n`);
    const semRef = rodar(raiz);
    assert.equal(semRef.status, 0, semRef.stderr);
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});
