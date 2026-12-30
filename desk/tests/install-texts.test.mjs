import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {STEPS} from '../src/setup/setup-flow.mjs';

/* #84: os requisitos do README envelheceram (Node 20 e OpenCode 2.2.4) e a
   instalação limpa leu texto que contradizia o `engines` e o pino real. Esta
   trava compara o que o README promete com desk/package.json e
   desk/src/tested-versions.json para os números não divergirem de novo. */
const DESK = path.resolve(import.meta.dirname, '..');
const readme = fs.readFileSync(path.join(DESK, '..', 'README.md'), 'utf8');
const readmeEn = fs.readFileSync(path.join(DESK, '..', 'README.en.md'), 'utf8');
const setup = fs.readFileSync(path.join(DESK, 'SETUP.md'), 'utf8');
const deskReadme = fs.readFileSync(path.join(DESK, 'README.md'), 'utf8');

function cited(pattern) {
  const match = readme.match(pattern);
  assert.ok(match, `README.md não cita ${pattern}`);
  return match[1];
}

test('o Node citado no README é o mínimo de engines.node', () => {
  const engines = JSON.parse(fs.readFileSync(path.join(DESK, 'package.json'), 'utf8')).engines.node;
  const minimum = engines.replace(/[^0-9.]/g, '');
  const citedNode = cited(/Node \*\*(\d+(?:\.\d+)*)\+\*\*/);
  assert.equal(citedNode, minimum, `README.md pede Node ${citedNode}+, mas desk/package.json exige ${engines}`);
});

test('o OpenCode citado no README é o pino de tested-versions.json', () => {
  const pinned = JSON.parse(fs.readFileSync(path.join(DESK, 'src', 'tested-versions.json'), 'utf8')).opencode;
  const citedOpenCode = cited(/\*\*OpenCode (\d+\.\d+\.\d+)\*\*/);
  assert.equal(citedOpenCode, pinned, `README.md cita OpenCode ${citedOpenCode}, mas o pino é ${pinned}`);
});

test('o doctor e o desk/README.md pedem o mesmo Node que engines.node', async () => {
  const engines = JSON.parse(fs.readFileSync(path.join(DESK, 'package.json'), 'utf8')).engines.node;
  const minimum = engines.replace(/[^0-9.]/g, '');
  const deskReadme = fs.readFileSync(path.join(DESK, 'README.md'), 'utf8');
  assert.ok(deskReadme.includes(`Requer Node ${minimum}+`), `desk/README.md deve pedir Node ${minimum}+`);
  const {doctorChecks} = await import('../doctor-checks.mjs');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'install-texts-'));
  const {rows} = doctorChecks({env: {LEARNING_DESK_RUNTIME: path.join(home, 'runtime')}, home});
  fs.rmSync(home, {recursive: true, force: true});
  const row = rows.find(item => item.name.startsWith('Node '));
  assert.equal(row?.name, `Node ${minimum}+ (setup a partir do código)`, `o doctor diz ${row?.name}`);
});

/* #580: a primeira abertura virou assistente em tela cheia e os textos de
   instalação continuaram descrevendo a barra e a folha antigas, além de
   apresentar o Claude Code como motor. Esta trava lê os passos reais do
   `setup-flow.mjs` e os nomes do locale e confere os dois lados do par. */
function stepNames(localeFile) {
  const locale = JSON.parse(fs.readFileSync(path.join(DESK, 'src', 'locales', localeFile), 'utf8'));
  return STEPS.map((step) => locale[`setup.step.${step}`]);
}

test('README e SETUP descrevem os sete passos atuais e o tema da primeira abertura (#580)', () => {
  const ptNames = stepNames('pt-BR.json');
  assert.deepEqual(ptNames, ['Boas-vindas', 'Como funciona', 'Nome', 'PDFs', 'Tutor', 'Abas', 'Pronto']);
  for (const [label, text] of [['README.md', readme], ['desk/README.md', deskReadme], ['desk/SETUP.md', setup]]) {
    for (const name of ptNames) assert.ok(text.includes(name), `${label} não cita o passo ${name}`);
    for (const theme of ['Sistema', 'Claro', 'Escuro']) assert.ok(text.includes(theme), `${label} não cita o tema ${theme}`);
  }
  const enNames = stepNames('en.json');
  for (const name of enNames) assert.ok(readmeEn.includes(name), `README.en.md não cita o passo ${name}`);
  for (const theme of ['System', 'Light', 'Dark']) assert.ok(readmeEn.includes(theme), `README.en.md não cita o tema ${theme}`);
});

test('textos de instalação não descrevem a folha antiga nem apresentam o Claude Code (#580)', () => {
  assert.doesNotMatch(setup, /Lista 0/, 'a folha "Lista 0" não existe no assistente atual');
  assert.doesNotMatch(setup, /na barra de cima/, 'o campo do nome não fica na barra de cima');
  for (const [label, text] of [['README.md', readme], ['README.en.md', readmeEn], ['desk/README.md', deskReadme], ['desk/SETUP.md', setup]]) {
    assert.doesNotMatch(text, /Claude Code|code\.claude\.com|claude auth login|claude-agent|doctor:claude|test:claude-ui|SDK oficial/, `${label} não pode apresentar o Claude Code (o motor oferecido é só o OpenCode)`);
  }
  assert.doesNotMatch(readme, /Claude/, 'a lista de provedores do README não promete Claude');
  assert.doesNotMatch(readmeEn, /Claude/, 'a lista de provedores do README.en não promete Claude');
});

/* Auditoria da primeira instalação: o SETUP atribuía o comando de terminal
   do login ao passo Tutor, mas a tela o mostra no Pronto (quando o tutor não
   está ligado); no Tutor, o login é pelas linhas do provedor. E o "próximos
   passos" do setup mandava escolher a pasta de dados logo de início, quando
   a pasta das notas só aparece (sugerida) no último passo do assistente. */
test('SETUP e o setup descrevem onde o login e a pasta das notas aparecem', () => {
  assert.doesNotMatch(setup, /o passo mostra o comando de login/, 'o comando de terminal não é do passo Tutor');
  assert.match(setup, /comando de login[^\n]*no \*\*Pronto\*\*/, 'o SETUP aponta o comando de login no Pronto');
  const setupScript = fs.readFileSync(path.join(DESK, 'scripts', 'setup.mjs'), 'utf8');
  assert.doesNotMatch(setupScript, /escolha a pasta de dados e pelo menos uma matéria/, 'a pasta das notas não vem antes da matéria');
  assert.match(setupScript, /pasta das notas é sugerida no último passo/, 'o setup aponta a pasta das notas no último passo');
});

test('o piso do Node exclui versões sem type stripping por padrão', async () => {
  const {minimumNode, nodeMeetsMinimum} = await import('../node-runtime.mjs');
  const lock = JSON.parse(fs.readFileSync(path.join(DESK, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages[''].engines.node, `>=${minimumNode}`);
  assert.equal(nodeMeetsMinimum('22.17.9'), false);
  assert.equal(nodeMeetsMinimum(minimumNode), true);
  assert.equal(nodeMeetsMinimum('24.0.0'), true);
});
