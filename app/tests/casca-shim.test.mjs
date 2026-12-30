// @ts-check
/* Shim B.1: prova o comportamento do window.desk mínimo — init real com
   curso sintético, tema da URL, stub nomeado logado para o resto. O invoke
   do Tauri é fakeado pelo __TAURI_INTERNALS__ que @tauri-apps/api lê. */
import test from 'node:test';
import assert from 'node:assert/strict';

const comandos = [];
globalThis.window = globalThis;
globalThis.location = {search: '?tema=escuro', href: 'tauri://localhost/casca.html?tema=escuro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (comando, args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') return {dir: '/tmp/casca-teste', estadoJson: null};
    return undefined;
  },
};

const shim = await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('init devolve dados iniciais com curso sintético legível pelo renderer', async () => {
  const dados = await desk.init();
  assert.equal(dados.courseId, 'curso-b1');
  assert.deepEqual(dados.courses.map((curso) => curso.id), ['mesa-free', 'curso-b1']);
  assert.equal(dados.courses[0].kind, 'free');
  assert.equal(dados.courses[1].kind, 'course');
  /* A paleta (⌘K) monta a seção Matérias de `courses` pulando só a ativa:
     com a matéria real ativa, sobra o item "Matéria: Livre" (allCourses). */
  const foraDaAtiva = dados.courses.filter((curso) => curso.id !== dados.courseId);
  assert.deepEqual(foraDaAtiva.map((curso) => curso.id), ['mesa-free']);
  /* O nome segue o idioma de boot do ambiente (Livre em pt, Free em en —
     a regra pelos dois idiomas é provada em casca-config). */
  assert.match(foraDaAtiva[0].name, /^(Livre|Free)$/);
  assert.equal(dados.needsSetup, false);
  assert.equal(dados.state.theme, 'dark');
  assert.equal(dados.config.vaultPath, '/tmp/casca-teste');
  assert.equal(dados.engine, 'opencode');
  assert.equal(dados.detectedOpenCode, '');
});

test('getConfig legado: config.courses sem a Livre (só a matéria real)', async () => {
  const cfg = await desk.getConfig();
  assert.deepEqual(cfg.config.courses.map((curso) => curso.id), ['curso-b1']);
  /* No legado o payload não traz `visibleCourses`; o renderer cai para
     `config.courses` (openSettings/fillSettingsForm) — a linha de matéria
     que ele pinta é só a real, nunca a Livre de `courses`. */
  const linhasDasMaterias = Array.isArray(cfg.visibleCourses) ? cfg.visibleCourses : cfg.config.courses;
  assert.deepEqual(linhasDasMaterias.map((curso) => curso.id), ['curso-b1']);
});

test('chamada não implementada vira stub nomeado logado, nunca silêncio', async () => {
  const antes = comandos.length;
  const retorno = await desk.metodoInexistenteDoB1({teste: 1});
  assert.equal(retorno, undefined);
  assert.ok(globalThis.window.__deskChamadasBoot.some((l) => l.includes('desk.metodoInexistenteDoB1')));
  assert.ok(comandos.slice(antes).some(([c]) => c === 'registrar_log'));
});

test('ouvinte on* registra e devolve cancelamento sem disparar', async () => {
  let disparou = false;
  const cancelar = desk.onMenuCheck(() => { disparou = true; });
  assert.equal(typeof cancelar, 'function');
  cancelar();
  assert.equal(disparou, false);
});

test('onSidechatEvent é o ouvinte real da fatia 5, não o stub on* que nunca dispara', async () => {
  const antes = globalThis.window.__deskChamadasBoot.length;
  const cancelar = desk.onSidechatEvent(() => {});
  assert.equal(typeof cancelar, 'function');
  const novas = globalThis.window.__deskChamadasBoot.slice(antes).join('\n');
  assert.ok(novas.includes('REAL desk.onSidechatEvent'), novas);
  assert.ok(!novas.includes('nunca dispara'), novas);
  cancelar();
});

test('save grava o estado na pasta isolada via comando casca', async () => {
  await desk.save({theme: 'light'});
  assert.ok(comandos.some(([c]) => c === 'casca_gravar_estado'));
});

test('só a janela principal instala o batimento de estudo; a lateral solta não instala timer próprio', async (t) => {
  /* 1.5.3: um único batimento no processo main, ativo conforme a janela
     principal (main.cjs:301; study-heartbeat.mts:32-46); a janela filha do
     chat lateral não instala timer (sidechat-window-host.cjs:139-142,191-211;
     sidechat-detach.mjs:193-198). */
  assert.ok(globalThis.window.__deskChamadasBoot.some(linha => linha.startsWith('REAL desk.studyHeartbeat ')));

  const intervalos = t.mock.method(globalThis, 'setInterval', () => ({unref() {}}));
  const internals = globalThis.__TAURI_INTERNALS__;
  globalThis.__TAURI_INTERNALS__ = {...internals, metadata: {currentWindow: {label: 'mesa-sidechat'}}};
  try {
    await import('../casca-real/shim-boot.mjs?janela-lateral');
    assert.ok(!intervalos.mock.calls.some(({arguments: [, atraso]}) => atraso === 15000),
      'janela lateral solta não instala batimento de estudo próprio (sidechat-detach.mjs:193-198)');
    assert.ok(!globalThis.window.__deskChamadasBoot.some(linha => linha.startsWith('REAL desk.studyHeartbeat ')),
      'janela lateral solta não registra batimento de estudo');
  } finally {
    globalThis.__TAURI_INTERNALS__ = internals;
  }
});
