/* Gate único do motor em produção (#721 etapa 1) e rede de segurança para a
   remoção do Claude (etapas 2/3): os dois cenários rodam no runner filho
   (`fixtures/engine-gate-runner.cjs`) sem TEST_MODE, com runtime fake.
   Sem o conserto da etapa 1, os dois falham: a Livre aceita `claude` pelo
   furo do `freeEngine` e o serviço nasce com o default `engine='claude'`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RUNNER = path.join(import.meta.dirname, 'fixtures', 'engine-gate-runner.cjs');
const TEST_ENV_KEYS = [
  'TEST_MODE', 'DESK_TEST', 'LEARNING_DESK_VISIBLE_ENGINES', 'LEARNING_DESK_RUNTIME',
  'LEARNING_DESK_CLAUDE_SDK_FACTORY', 'LEARNING_DESK_CLAUDE_HOME', 'LEARNING_DESK_CLAUDE_DETECT',
  'LEARNING_DESK_OPENCODE', 'LEARNING_DESK_OPENCODE_SHELL',
];

/** Roda um cenário do runner num processo limpo, sem nenhuma chave de teste. */
function runScenario(name) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), `mesa-engine-gate-${name}-`));
  try {
    const env = {...process.env};
    for (const key of TEST_ENV_KEYS) delete env[key];
    const run = spawnSync(process.execPath, [RUNNER, name, runtime], {encoding: 'utf8', env, timeout: 120000});
    const match = /__RESULT__ (\{.*\})\s*$/m.exec(String(run.stdout || ''));
    assert.ok(match, `runner ${name} não devolveu resultado (status ${run.status}):\n${String(run.stdout || '').slice(-2000)}\n${String(run.stderr || '').slice(-2000)}`);
    const result = JSON.parse(match[1]);
    assert.equal(result.fatal, undefined, `runner ${name} morreu: ${result.fatal}`);
    assert.equal(run.status, 0, `runner ${name} saiu com ${run.status}`);
    return result;
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
}

test('produção sem TEST_MODE: nenhum caminho instancia ClaudeAdapter nem pede claude-*', () => {
  const result = runScenario('gate');
  const {steps} = result;
  assert.deepEqual(steps.visible.engines, ['opencode']);
  assert.equal(steps.newSessionClaude.engine, 'opencode', 'sessão nova com motor invisível cai no padrão');
  assert.match(steps.newSessionClaude.base, /^opencode-/);
  assert.equal(steps.resumeOldClaude.engine, 'opencode', 'resume de sessão Claude antiga começa sessão nova');
  assert.equal(steps.resumeOldClaude.sameAsOld, false);
  /* O furo provado da issue: sem consultar `visibleEngines`, isto nascia `claude-*.json`. */
  assert.equal(steps.freeClaude.engine, 'opencode', 'Livre nova nunca nasce no motor invisível');
  assert.match(steps.freeClaude.base, /^opencode-/);
  /* O outro furo: sem motor declarado, o serviço voltava ao Claude invisível. */
  assert.equal(steps.serviceDefault.threw, true, 'serviço sem motor declarado recusa nascer');
  assert.match(steps.serviceDefault.message, /^engine inválido: recebido undefined; esperado string\(1\.\.\)/);
  assert.equal(steps.serviceEmptyEngine.threw, true, 'motor vazio também é recusa, com o valor recebido');
  assert.equal(steps.serviceExplicit.engine, 'opencode');
  assert.equal(steps.principalBridge.engine, 'opencode');
  assert.equal(steps.principalBridge.prepareClaudeCalls, 0);
  assert.equal(steps.sidechat.openedEngine, 'opencode');
  assert.equal(steps.sidechat.sentOk, true, 'o lateral enviou pelo canal permitido');
  assert.equal(steps.sidechat.sideAdapterSent, 1);
  assert.equal(steps.sidechat.prepareClaudeSideCalls, 0);
  assert.equal(steps.sidechat.claudeBinaryCalls, 0);
  assert.equal(result.claudeAdapterInstances, 0, 'ClaudeAdapter nunca foi instanciado em produção');
  assert.deepEqual(result.claudeLoadsDuringPaths, [], 'nenhum caminho de produção pede claude-* depois da carga dos hosts');
});

test('rede de segurança: descritor Claude antigo lista e abre só-leitura sem carregar claude-*', () => {
  /* Este cenário só usa módulos que sobrevivem às etapas 2/3 (conversas,
     Livre e a vista) — ele tem de continuar verde quando os `claude-*.cjs`
     sumirem do disco e da produção. */
  const result = runScenario('legacy');
  const {steps} = result;
  assert.ok(steps.listed, 'a sessão antiga aparece na lista da Livre');
  assert.equal(steps.listed.engine, 'claude');
  assert.equal(steps.listed.preview, 'Pergunta sintética antiga');
  assert.equal(steps.openedSessionIsOld, true, 'abrir pela lista põe o descritor antigo como sessão');
  assert.deepEqual(steps.messages, ['Pergunta sintética antiga', 'Resposta sintética antiga']);
  assert.equal(steps.descriptorUnchanged, true, 'listar/abrir não reescreve o descritor antigo');
  assert.notEqual(steps.elected.id, 'conversa-claude-antiga', 'a Livre não elege o motor invisível como ativa');
  assert.match(steps.elected.base, /^opencode-/);
  assert.equal(steps.createdFree.engine, 'opencode', 'sessão Livre nova ao lado da antiga nasce no motor visível');
  assert.deepEqual(steps.claudeCacheLoads, [], 'nenhum claude-*.cjs foi carregado para ler o histórico');
  assert.deepEqual(steps.claudeStubCalls, [], 'ler o descritor antigo não chama nada do ambiente Claude arrastado pela cadeia');
});
