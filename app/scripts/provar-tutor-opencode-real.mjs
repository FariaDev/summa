// @ts-check
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import {setTimeout as esperarMs} from 'node:timers/promises';

import {lancarAppIsolado, ambienteIsolado, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {localizarTauriDriver} from './capturar-tauri-webdriver.mjs';

const CURSO = 'Curso sintético — tutor real';
const CHAVE = 'sk-test-summa-tutor-local';
const MODELO = 'summa-proof';
const RESPOSTA = 'Tutor local da Summa: dois mais dois são quatro.';
const PERGUNTA = 'Quanto é dois mais dois? (prova local)';
const FERRAMENTA = 'Use a calculadora da Summa em 6*7+0.5 (prova local)';
const DEPOIS_DE_DORMIR = 'E depois de o motor dormir, lembra da conversa? (prova local)';
const LEMBREI = 'Lembro: a conta deu quarenta e dois e meio.';
const PARAR = 'Teste SUMMA_CANCELAR: aguarde minha interrupção.';

function provedorLocal() {
  const fatos = {respostas: 0, lentas: 0, interrompidas: 0, ferramentas: /** @type {string[]} */ ([]), conta: '', memoria: false, rotas: /** @type {string[]} */ ([])};
  const servidor = createServer(async (req, res) => {
    const corpo = [];
    for await (const chunk of req) corpo.push(chunk);
    const texto = Buffer.concat(corpo).toString('utf8');
    fatos.rotas.push(req.url ?? '');
    if (req.headers.authorization !== `Bearer ${CHAVE}`) {
      res.writeHead(401).end();
      return;
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404).end();
      return;
    }
    const pedido = JSON.parse(texto);
    const ultimo = pedido.messages?.findLast((/** @type {{role: string}} */ m) => m.role === 'user');
    const pergunta = JSON.stringify(ultimo?.content ?? '');
    const lento = pergunta.includes(PARAR);
    const principal = pergunta.includes(PERGUNTA);
    const item = {id: 'chatcmpl-summa-proof', object: 'chat.completion.chunk', created: 1700000000, model: MODELO};
    const dados = (/** @type {object} */ delta, /** @type {string|null} */ finish_reason = null) =>
      `data: ${JSON.stringify({...item, choices: [{index: 0, delta, finish_reason}]})}\n\n`;
    res.writeHead(200, {'Content-Type': 'text/event-stream'});
    if (pergunta.includes(FERRAMENTA)) {
      const volta = pedido.messages.at(-1);
      if (volta?.role === 'tool') {
        fatos.conta = JSON.stringify(volta.content);
        res.end(dados({role: 'assistant', content: `Calculadora respondeu: ${fatos.conta}`}) + dados({}, 'stop') + 'data: [DONE]\n\n');
        return;
      }
      const nomes = (pedido.tools ?? []).map((/** @type {any} */ t) => String(t.function?.name));
      const nome = nomes.find((/** @type {string} */ n) => /calcular$/.test(n));
      if (nome) {
        fatos.ferramentas = nomes;
        res.end(dados({role: 'assistant', tool_calls: [{index: 0, id: 'call_summa_1', type: 'function',
          function: {name: nome, arguments: JSON.stringify({expressao: '6*7+0.5'})}}]}) + dados({}, 'tool_calls') + 'data: [DONE]\n\n');
        return;
      }
    }
    if (pergunta.includes(DEPOIS_DE_DORMIR) && (pedido.tools ?? []).length) {
      /* Contexto inteiro: a pergunta, a resposta e o resultado da ferramenta de antes de dormir. */
      fatos.memoria = [PERGUNTA, RESPOSTA, FERRAMENTA, '42'].every((t) => JSON.stringify(pedido.messages).includes(t))
        && pedido.tools.some((/** @type {any} */ t) => /calcular$/.test(String(t.function?.name)));
      res.end(dados({role: 'assistant', content: LEMBREI}) + dados({}, 'stop') + 'data: [DONE]\n\n');
      return;
    }
    res.write(dados({role: 'assistant', content: lento ? 'Resposta longa iniciada.' : principal ? RESPOSTA : 'Tutor local'}));
    if (lento) {
      fatos.lentas++;
      const pulsar = setInterval(() => res.write(': esperando cancelamento\n\n'), 250);
      res.once('close', () => {clearInterval(pulsar); fatos.interrompidas++;});
    } else {
      if (principal) fatos.respostas++;
      res.end(dados({}, 'stop') + 'data: [DONE]\n\n');
    }
  });
  return {servidor, fatos};
}

/** @param {ReturnType<typeof criarBaseIsolada>} iso @param {string} binario @param {string} provedor @param {string} tema */
function ambienteDaProva(iso, binario, provedor, tema) {
  const curso = path.join(iso.runtimeDir, 'curso');
  mkdirSync(curso);
  writeFileSync(path.join(iso.runtimeDir, 'config.json'), JSON.stringify({
    runtimePath: iso.runtimeDir, opencodePath: binario,
    courses: [{id: 'curso-tutor-real', name: CURSO, path: curso, color: '#graphite'}],
  }));
  writeFileSync(path.join(iso.runtimeDir, 'estado.json'), JSON.stringify({
    theme: tema === 'escuro' ? 'dark' : 'light', releaseNotesSeen: '1.5.3',
    setupCompleted: true, courseId: 'curso-tutor-real',
  }));
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '0',
    XDG_CONFIG_HOME: path.join(iso.base, 'xdg-config'), XDG_CACHE_HOME: path.join(iso.base, 'xdg-cache'),
    OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_AUTOUPDATE: '1',
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      provider: {openai: {npm: '@ai-sdk/openai-compatible', whitelist: [MODELO], options: {baseURL: provedor},
        models: {[MODELO]: {name: 'Summa Proof', limit: {context: 65536, output: 1024}}}}},
      model: `openai/${MODELO}`,
    }),
  });
  for (const k of Object.keys(env)) {
    if (/^(LEARNING_DESK_(OPENCODE|RUNTIME)|OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|MODELS_PATH|MODELS_URL|SERVER_PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete env[k];
  }
  return env;
}

/** @template T @param {() => T|Promise<T>} ler @param {string} etapa */
async function ate(ler, etapa) {
  for (let i = 0; i < 150; i++) {
    const valor = await Promise.resolve().then(ler).catch(() => null);
    if (valor) return valor;
    await esperarMs(250);
  }
  throw Error(`Tempo esgotado: ${etapa}`);
}

/** @param {number} porta */
function webdriver(porta) {
  return async (/** @type {string} */ method, /** @type {string} */ rota, /** @type {unknown} */ corpo) => {
    const res = await fetch(`http://127.0.0.1:${porta}${rota}`, {
      method, headers: {'Content-Type': 'application/json'},
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) throw Error(`WebDriver ${method} ${rota}: HTTP ${res.status}`);
    return (await res.json()).value;
  };
}

/** @param {ReturnType<typeof webdriver>} wd @param {string} sessao @param {string} saida @param {ReturnType<typeof provedorLocal>['fatos']} fatos @param {boolean} dormir */
async function exercitar(wd, sessao, saida, fatos, dormir) {
  const rota = `/session/${sessao}`;
  const executar = (/** @type {string} */ script, /** @type {unknown[]} */ args = []) =>
    wd('POST', rota + '/execute/sync', {script, args});
  const aguardar = (/** @type {string} */ script, /** @type {unknown[]} */ args = []) =>
    wd('POST', rota + '/execute/async', {script: `const fim=arguments[arguments.length-1];Promise.resolve().then(()=>{${script}}).then(fim, e=>fim({erro:String(e)}))`, args});
  const foto = async (/** @type {string} */ nome) => writeFileSync(path.join(saida, nome + '.png'),
    Buffer.from(await wd('GET', rota + '/screenshot'), 'base64'));
  const invoke = (/** @type {string} */ comando) => aguardar('return window.__TAURI_INTERNALS__.invoke(arguments[0]);', [comando]);
  await wd('POST', rota + '/timeouts', {script: 35000});
  await wd('POST', rota + '/window/rect', {width: 1200, height: 800}).catch(() => null);
  await ate(() => executar('return window.desk && document.querySelector("header")?.textContent.includes(arguments[0]);', [CURSO]), CURSO);
  exigirMateriaSintetica(await executar('return document.querySelector("header").textContent;'), CURSO);
  const base1 = await invoke('casca_tutor_subir');
  assert.match(base1, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal((await fetch(base1 + '/api/integration')).status, 401);
  const antes = await ate(async () => {
    const lista = await aguardar('return window.desk.opencodeProviders();');
    return lista.providers?.some((/** @type {{id: string, methods: unknown[]}} */ p) => p.id === 'openai' && p.methods.length) && lista;
  }, 'OpenCode publicou os métodos de login');
  assert.equal(antes.state, 'ready');
  assert.equal(antes.providers.find((/** @type {{id: string}} */ p) => p.id === 'openai').status, 'off');
  await executar('dispatchEvent(new CustomEvent("desk-open-settings",{detail:{section:"pastas",focus:"#cfg-opencode-providers"}}));');
  const cartao = '#settings-dialog[open] #cfg-opencode-providers .op-provider[data-provider="openai"]';
  await ate(() => executar('const row=document.querySelector(arguments[0]); return row?.dataset.state==="off" && !!row.querySelector("[data-action=key]");', [cartao]), 'login do provedor visível');
  await executar('document.querySelector(arguments[0]).scrollIntoView({block:"center"});', [cartao]);
  await foto('provedor-desconectado');
  await executar('document.querySelector(arguments[0]+" [data-action=key]").click();', [cartao]);
  await executar('const row=document.querySelector(arguments[0]); row.querySelector("[data-role=key-input]").value=arguments[1]; row.querySelector("[data-action=key-submit]").click();', [cartao, CHAVE]);
  await ate(async () => (await fetch(base1).catch(() => null)) === null, 'porta antiga fechada após login');
  const depois = await ate(async () => {
    const lista = await aguardar('return window.desk.opencodeProviders();');
    return lista.providers?.some((/** @type {{id: string, status: string}} */ p) => p.id === 'openai' && p.status === 'connected') && lista;
  }, 'OpenCode recarregou a credencial');
  assert.equal(depois.providers.find((/** @type {{id: string}} */ p) => p.id === 'openai').status, 'connected');
  await ate(() => executar('return document.querySelector(arguments[0])?.dataset.state==="connected";', [cartao]), 'login confirmado na tela');
  await executar('document.querySelector(arguments[0]).scrollIntoView({block:"center"});', [cartao]);
  await foto('provedor-conectado');
  await executar('document.querySelector("#settings-dialog").close();');
  console.log('Login de provedor: desconectado → conectado após reiniciar o serve; HTTP sem autenticação = 401.');
  const base2 = await invoke('casca_tutor_subir');
  const chat = await aguardar('return window.desk.connect();');
  assert.ok(chat.models?.some((/** @type {{id: string, provider: string}} */ m) => m.id === MODELO && m.provider === 'openai'), JSON.stringify(chat).slice(0, 300));
  await aguardar('return window.desk.settings({model:arguments[0]});', [`openai/${MODELO}`]);
  /** @param {string} texto */
  const enviar = async (texto) => {
    const enviado = await executar(`const f=document.querySelector('#composer-field'); f.value=arguments[0];
      f.dispatchEvent(new Event('input',{bubbles:true})); const b=document.querySelector('#send'); if(b.disabled)return false; b.click(); return true;`, [texto]);
    assert.equal(enviado, true, 'botão Enviar habilitado');
  };
  await enviar(PERGUNTA);
  await ate(() => executar('return document.querySelector("#messages").textContent.includes(arguments[0]);', [RESPOSTA]), 'resposta no chat');
  await foto('chat-real');
  await ate(() => executar('return document.querySelector("#stop").hidden;'), 'primeira resposta concluída');
  assert.ok(fatos.respostas >= 1);
  console.log('Chat: o navegador exibiu a resposta em português do provedor local autenticado.');
  await enviar(FERRAMENTA);
  await ate(() => fatos.conta, 'resultado da ferramenta da Summa no provedor');
  assert.match(fatos.conta, /42[.,]5/);
  await ate(() => executar('return document.querySelector("#messages").textContent.includes("Calculadora respondeu") && document.querySelector("#stop").hidden;'), 'resposta com a ferramenta');
  console.log(`Ferramentas: o OpenCode chamou a calculadora da Summa e recebeu ${fatos.conta}; ${fatos.ferramentas.length} oferecidas ao modelo.`);
  if (dormir) {
    console.log('Ociosidade: esperando o motor dormir (até 12 min).');
    const inicio = Date.now();
    while ((await fetch(base2).catch(() => null)) !== null) {
      assert.ok(Date.now() - inicio < 12 * 60_000, 'o motor devia ter dormido em 10 min sem uso');
      await esperarMs(5000);
    }
    console.log(`Ociosidade: o motor saiu depois de ${Math.round((Date.now() - inicio) / 1000)} s sem uso.`);
    await foto('motor-dormindo');
    const envio = Date.now();
    await enviar(DEPOIS_DE_DORMIR);
    await ate(() => executar('return document.querySelector("#messages").textContent.includes(arguments[0]);', [LEMBREI]), 'resposta depois de religar');
    assert.equal(fatos.memoria, true, 'contexto e ferramentas de volta depois de religar');
    await ate(() => executar('return document.querySelector("#stop").hidden;'), 'resposta depois de religar concluída');
    console.log(`Ociosidade: a mensagem seguinte religou o motor em ${Date.now() - envio} ms, com a conversa e as ferramentas inteiras.`);
    await foto('motor-religado');
  }
  await executar('window.__tutorProof = []; window.desk.onEvent(e => window.__tutorProof.push(e));');
  await enviar(PARAR);
  await ate(() => fatos.lentas, 'stream pendente no provedor');
  await executar('document.querySelector("#stop").click();');
  await ate(() => fatos.interrompidas, 'stream cancelado pelo OpenCode');
  await ate(() => executar('return document.querySelector("#stop").hidden;'), 'UI liberada após Parar');
  const desfecho = await executar('return window.__tutorProof.filter(e => ["desk_error", "agent_settled"].includes(e.type));');
  assert.deepEqual(desfecho.map((/** @type {any} */ e) => [e.type, e.cancelled, e.isError]), [['agent_settled', true, false]]);
  await foto('chat-cancelado');
  console.log('Cancelamento: Parar fechou o stream no provedor e liberou a caixa de mensagem.');
  const baseFinal = await invoke('casca_tutor_subir');
  await executar('void window.__TAURI_INTERNALS__.invoke("casca_fechar_janela");').catch(() => null);
  await ate(async () => (await fetch(baseFinal).catch(() => null)) === null, 'serve encerrado na saída do Tauri');
  console.log('Saída: a porta do opencode serve fechou com a janela.');
}

const argv = process.argv.slice(2);
const valor = (/** @type {string} */ nome) => argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '';
const binario = valor('--binario');
const opencode = valor('--opencode');
const saida = valor('--saida');
const tema = valor('--tema') || 'claro';
assert.ok(binario && opencode && saida, 'uso: --binario <Tauri> --opencode <OpenCode 2.4.6> --saida <pasta> [--tema escuro] [--ociosidade] [--manual]');
mkdirSync(saida, {recursive: true});
const iso = criarBaseIsolada('tutor-real', path.join(saida, 'isolado-' + Date.now()));
const {servidor, fatos} = provedorLocal();
servidor.listen(0, '127.0.0.1');
await once(servidor, 'listening');
const endereco = servidor.address();
assert.ok(endereco && typeof endereco !== 'string');
const env = ambienteDaProva(iso, path.resolve(opencode), `http://127.0.0.1:${endereco.port}/v1`, tema);
const manual = argv.includes('--manual') || process.platform === 'darwin';
const porta = Number(valor('--porta') || 4444);
const wd = webdriver(porta);
const filho = manual ? lancarAppIsolado(iso, path.resolve(binario), [], {env, stdio: 'inherit'}) :
  lancarAppIsolado(iso, localizarTauriDriver(null), ['--port', String(porta), ...(valor('--native-driver') ? ['--native-driver', valor('--native-driver')] : [])],
    {env, stdio: 'inherit', windowsHide: true});
let sessao = '';
try {
  if (manual) {
    console.log(`Confira o título "${CURSO}" antes da captura. No Tutor de Configurações, conecte ChatGPT com a chave sintética ${CHAVE}. Escolha Summa Proof e envie "${PERGUNTA}"; espere "${RESPOSTA}". Envie "${PARAR}", pressione Parar e feche a janela.`);
    await once(filho, 'exit');
    assert.ok(fatos.respostas && fatos.interrompidas, 'faltou a resposta ou o cancelamento observado no provedor');
  } else {
    await ate(() => wd('GET', '/status'), 'WebDriver');
    sessao = (await wd('POST', '/session', {capabilities: {alwaysMatch: {'tauri:options': {application: path.resolve(binario)}}}})).sessionId;
    await exercitar(wd, sessao, saida, fatos, argv.includes('--ociosidade'));
  }
} finally {
  if (sessao) {
    await wd('POST', `/session/${sessao}/execute/async`, {
      script: 'const fim=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke("casca_tutor_parar").then(fim, fim);', args: [],
    }).catch(() => null);
    await wd('DELETE', '/session/' + sessao).catch(() => null);
  }
  if (filho.exitCode === null) filho.kill();
  servidor.closeAllConnections();
  servidor.close();
  console.log(JSON.stringify(fatos));
}
