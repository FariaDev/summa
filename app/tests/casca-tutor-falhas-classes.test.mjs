// @ts-check
/* Classes restantes de falha do provedor no tradutor do tutor (espelho de
   `opencode-failure.mts` + `opencode-provider-auth.mts`): free-tier,
   free-limit, rede, inalcançável, o detalhe cru só no desk.log e a corrida
   de escolha concorrente na recuperação de modelo recusado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {
  MSG_COMPACTACAO_FALHOU, MSG_GRATIS_LIMITE, MSG_GRATIS_RECUSADO, MSG_MODELO_INDISPONIVEL, MSG_PROVEDOR_FALHOU,
  MSG_REDE, MSG_SERVICO_INALCANCAVEL, MSG_TURNO_FALHOU,
  cargaDeErroDoTurno, criarRecuperacaoModelo, ehErroDeRede, ehGratisLimite, ehGratisRecusado,
  ehRecusaDeConta, ehRecusaDeModelo, ehServicoInalcancavel, mensagemFalhaProvedor, redigirDetalheDoErro,
} from '../casca-real/tutor-falhas.mjs';
import {
  FREE_LIMIT_429, FREE_TIER_403, INVALID_GRANT_400, MODEL_NOT_FOUND_400,
  PROVIDER_TRANSPORT_ECONNREFUSED, PROVIDER_TRANSPORT_SELF_SIGNED,
} from '../testes-fakes/fake-opencode.mjs';

const catalogo = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));
const SEM_REDE = {message: 'fetch failed', cause: {code: 'EAI_AGAIN', message: 'getaddrinfo EAI_AGAIN api.openai.com'}};

test('falhas: free-tier, free-limit, rede e inalcançável têm a classe e a frase do catálogo fiel', () => {
  assert.equal(catalogo['opencode.event.freeTier'], 'O OpenCode Zen recusou o modelo grátis nesta sessão. Comece uma nova sessão ou escolha um modelo da sua conta.');
  assert.equal(catalogo['opencode.event.freeLimit'], 'O modelo grátis não respondeu aqui. Entre numa conta ou use uma chave.');
  assert.equal(catalogo['opencode.event.network'], 'Sem conexão para alcançar o modelo. Confira sua internet e envie de novo; sua mensagem continua na sessão.');
  assert.equal(catalogo['opencode.event.providerUnreachable'], 'Não foi possível falar com o serviço. Se ele for local, suba o serviço e tente de novo; se for remoto, confira o endereço e o certificado.');
  assert.equal(MSG_GRATIS_RECUSADO, '\uE000opencode.event.freeTier');
  assert.equal(MSG_GRATIS_LIMITE, '\uE000opencode.event.freeLimit');
  assert.equal(MSG_REDE, '\uE000opencode.event.network');
  assert.equal(MSG_SERVICO_INALCANCAVEL, '\uE000opencode.event.providerUnreachable');

  assert.equal(ehGratisRecusado(FREE_TIER_403), true);
  assert.equal(ehGratisRecusado({status: 403, response: {body: '{"error":{"type":"Outro"}}'}}), false);
  assert.equal(ehGratisLimite(FREE_LIMIT_429), true);
  assert.equal(ehGratisLimite({status: 429, response: {body: '{"error":{"type":"FreeUsageLimitError"}}'}}), true);
  assert.equal(ehGratisLimite({message: 'Free usage limit reached.'}), true);
  assert.equal(ehErroDeRede(SEM_REDE), true);
  assert.equal(ehErroDeRede({code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND api.openai.com'}), true);
  assert.equal(ehErroDeRede({message: 'fetch failed'}), true);
  assert.equal(ehErroDeRede({message: 'quota exceeded'}), false);
  assert.equal(ehServicoInalcancavel(PROVIDER_TRANSPORT_ECONNREFUSED), true);
  assert.equal(ehServicoInalcancavel(PROVIDER_TRANSPORT_SELF_SIGNED), true);
  assert.equal(ehServicoInalcancavel({code: 'CERT_HAS_EXPIRED', message: 'certificado vencido'}), true);
  assert.equal(ehServicoInalcancavel(SEM_REDE), false);
  assert.equal(ehRecusaDeConta(FREE_TIER_403), false, 'o 403 do grátis não é conta recusada');
  assert.equal(ehRecusaDeModelo(FREE_TIER_403), false);

  assert.equal(mensagemFalhaProvedor(FREE_TIER_403), MSG_GRATIS_RECUSADO);
  assert.equal(mensagemFalhaProvedor(FREE_LIMIT_429), MSG_GRATIS_LIMITE);
  assert.equal(mensagemFalhaProvedor(SEM_REDE), MSG_REDE);
  assert.equal(mensagemFalhaProvedor(PROVIDER_TRANSPORT_ECONNREFUSED), MSG_SERVICO_INALCANCAVEL);
  assert.equal(mensagemFalhaProvedor({message: 'quota exceeded'}), MSG_PROVEDOR_FALHOU);
  assert.equal(mensagemFalhaProvedor({}), MSG_TURNO_FALHOU);

  /* Detalhe cru só para o log na conta e no fallback sem classe (turnErrorPayload). */
  assert.equal(cargaDeErroDoTurno(FREE_TIER_403).detalhe, '');
  assert.equal(cargaDeErroDoTurno(FREE_LIMIT_429).detalhe, '');
  assert.equal(cargaDeErroDoTurno(SEM_REDE).detalhe, '');
  assert.equal(cargaDeErroDoTurno({message: 'quota exceeded'}).detalhe, 'quota exceeded');
  assert.equal(cargaDeErroDoTurno(INVALID_GRANT_400).auth, true);
  assert.ok(cargaDeErroDoTurno(INVALID_GRANT_400).detalhe.includes('invalid_grant'));
  assert.equal(cargaDeErroDoTurno({}).detalhe, '');
});

test('falhas: o detalhe do desk.log redige segredo e caminho pessoal e mantém o resto', () => {
  const sujo = 'chave sk-teste-1234567890abcdef em /Users/wolf/Developer e authorization: Bearer abc.def token=xyz';
  const limpo = redigirDetalheDoErro(sujo);
  assert.equal(limpo.includes('sk-teste-1234567890abcdef'), false);
  assert.equal(limpo.includes('wolf'), false);
  assert.equal(limpo.includes('/Users/'), false);
  assert.equal(limpo.includes('Bearer abc.def'), false);
  assert.equal(limpo.includes('token=xyz'), false);
  assert.ok(limpo.includes('em ~'));
  assert.ok(limpo.includes('chave'));
});

function tradutorComRegistro() {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  /** @type {string[]} */
  const logs = [];
  /** @type {Array<{turnKey: string, model: string}>} */
  const recusas = [];
  /** @type {string[]} */
  const abertos = [];
  const tradutor = criarTradutorTutor({
    emitir: (e) => eventos.push(e), conversationId: 'c',
    aoRecusarModelo: (info) => recusas.push(info),
    aoAbrirTurno: (runId) => abertos.push(runId),
    aoRegistrarLog: (linha) => logs.push(linha),
  });
  return {eventos, logs, recusas, abertos, tradutor};
}

/**
 * @param {unknown} erro
 * @param {string} mensagemEsperada
 */
function turnoQueFalha(erro, mensagemEsperada) {
  const {eventos, logs, tradutor} = tradutorComRegistro();
  tradutor.abrirTurno('run-classe', 'opencode/deepseek-v4.1-flash-free');
  tradutor.receberSse('session.step.started', {sessionID: 'ses_1', assistantMessageID: 'msg_a1'});
  tradutor.receberSse('session.step.failed', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', error: erro});
  tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: erro});
  const falha = eventos.find((e) => e.type === 'desk_error');
  assert.ok(falha, 'desk_error emitido');
  assert.equal(falha.message, mensagemEsperada);
  assert.equal(falha.code, 'OPENCODE_TURN_FAILED');
  assert.equal(falha.fatal, false);
  assert.equal(eventos.at(-1)?.type, 'agent_settled');
  assert.equal(eventos.at(-1)?.isError, true);
  return {eventos, logs, falha};
}

test('tradutor: free-tier, free-limit, rede e inalcançável viram a frase da classe, sem texto cru', () => {
  const tier = turnoQueFalha(FREE_TIER_403, MSG_GRATIS_RECUSADO);
  assert.equal(tier.falha.message.includes('FreeTierError'), false);
  assert.deepEqual(tier.logs, [], 'classe conhecida não grava detalhe no desk.log');

  const limite = turnoQueFalha(FREE_LIMIT_429, MSG_GRATIS_LIMITE);
  assert.equal(limite.falha.message.includes('FreeUsageLimitError'), false);
  assert.deepEqual(limite.logs, []);

  const rede = turnoQueFalha(SEM_REDE, MSG_REDE);
  assert.equal(rede.falha.message.includes('EAI_AGAIN'), false);
  assert.deepEqual(rede.logs, []);

  const inalcancavel = turnoQueFalha(PROVIDER_TRANSPORT_ECONNREFUSED, MSG_SERVICO_INALCANCAVEL);
  assert.equal(inalcancavel.falha.message.includes('ECONNREFUSED'), false);
  assert.deepEqual(inalcancavel.logs, []);
});

test('tradutor: conta e fallback sem classe gravam o detalhe cru redigido só no log', () => {
  const conta = tradutorComRegistro();
  conta.tradutor.abrirTurno('run-conta', 'xai/grok-4.7');
  conta.tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: INVALID_GRANT_400});
  assert.ok(conta.logs.some((linha) => linha.startsWith('erro do provedor:') && linha.includes('invalid_grant')));
  assert.equal(conta.eventos.some((e) => e.type === 'desk_error'), false);
  assert.equal(parseMessage(conta.eventos.find((e) => e.type === 'turn_mark')?.message)?.key, 'opencode.event.providerAuth');

  const generico = tradutorComRegistro();
  generico.tradutor.abrirTurno('run-erro', '');
  generico.tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: {message: 'quota exceeded sk-segredo-1234567890', cause: {message: 'em /Users/wolf/x'}}});
  const erro = generico.eventos.find((e) => e.type === 'desk_error');
  assert.equal(erro.message, MSG_PROVEDOR_FALHOU);
  assert.equal(erro.message.includes('quota exceeded'), false);
  assert.equal(erro.message.includes('sk-segredo'), false);
  assert.ok(generico.logs.length === 1);
  assert.ok(generico.logs[0].startsWith('erro do provedor:'));
  assert.ok(generico.logs[0].includes('quota exceeded'));
  assert.equal(generico.logs[0].includes('sk-segredo'), false);
  assert.equal(generico.logs[0].includes('/Users/wolf'), false);
});

test('tradutor: session.error com recusa de modelo marca o turno e pede a recuperação', () => {
  const {eventos, logs, recusas, abertos, tradutor} = tradutorComRegistro();
  tradutor.abrirTurno('run-ses', 'openai/gpt-6.2-astra');
  tradutor.receberSse('session.step.started', {sessionID: 'ses_1', assistantMessageID: 'msg_a1'});
  tradutor.receberSse('session.error', {sessionID: 'ses_1', error: MODEL_NOT_FOUND_400});
  assert.deepEqual(abertos, ['run-ses']);
  const marca = eventos.find((e) => e.type === 'turn_mark');
  assert.ok(marca, 'turn_mark emitido');
  assert.equal(marca.message, MSG_MODELO_INDISPONIVEL);
  assert.deepEqual(recusas, [{turnKey: 'run-ses', model: 'openai/gpt-6.2-astra'}]);
  assert.equal(eventos.some((e) => e.type === 'desk_error'), false);
  assert.equal(eventos.at(-1)?.type, 'agent_settled');
  assert.equal(eventos.at(-1)?.isError, true);
  assert.ok(logs.some((linha) => linha.startsWith('erro do provedor:') && linha.includes('model_not_found')));
});

test('tradutor: session.error classificado e compactação que falha seguem a frase fiel e o log', () => {
  const {eventos, logs, tradutor} = tradutorComRegistro();
  tradutor.abrirTurno('run-ses-2', 'opencode/deepseek-v4.1-flash-free');
  tradutor.receberSse('session.error', {sessionID: 'ses_1', error: FREE_LIMIT_429});
  const erro = eventos.find((e) => e.type === 'desk_error');
  assert.equal(erro.code, 'OPENCODE_SESSION_ERROR');
  assert.equal(erro.message, MSG_GRATIS_LIMITE);
  /* `opencode-events.cjs:301` emite `turnErrorPayload` sem `fatal`; só o
     `execution.failed` (`:224`) põe `fatal:false`. */
  assert.equal(Object.hasOwn(erro, 'fatal'), false);
  assert.equal(logs.length, 0);

  const compact = tradutorComRegistro();
  compact.tradutor.abrirTurno('run-compact', '');
  compact.tradutor.receberSse('session.compaction.started', {sessionID: 'ses_1', reason: 'threshold'});
  compact.tradutor.receberSse('session.compaction.failed', {sessionID: 'ses_1', reason: 'threshold', error: {message: 'insufficient credits zzz'}});
  assert.equal(compact.eventos.find((e) => e.type === 'desk_error')?.message, MSG_COMPACTACAO_FALHOU);
  assert.ok(compact.logs.some((linha) => linha.startsWith('compactação falhou:') && linha.includes('insufficient credits zzz')));
});

function adiado() {
  let resolver = (/** @type {any} */ _valor) => {};
  const promessa = new Promise((res) => { resolver = res; });
  return {promessa, resolver};
}

function cenarioDeRecuperacao() {
  let selecao = {model: 'openai/gpt-6.2-astra', effort: null, name: 'GPT 6.2 Astra'};
  const definicoes = [];
  const aplicados = [];
  const avisos = [];
  const logs = [];
  const buscarPadrao = adiado();
  const aplicarNaSessao = async (/** @type {string} */ modelo) => { aplicados.push(modelo); return true; };
  const recuperacao = criarRecuperacaoModelo({
    lerSelecao: () => selecao,
    buscarPadrao: () => buscarPadrao.promessa,
    aplicarNaSessao,
    definirSelecao: async (novo) => { definicoes.push(novo); selecao = /** @type {any} */ (novo); },
    avisar: (info) => { avisos.push({...info, selecaoNoAviso: selecao?.model}); },
    logar: (linha) => logs.push(linha),
  });
  return {
    recuperacao, buscarPadrao, definicoes, aplicados, avisos, logs,
    selecao: () => selecao,
    definir: (/** @type {any} */ novo) => { selecao = novo; },
  };
}

test('recuperação: escolha do aluno durante a consulta do padrão vence o aviso atrasado', async () => {
  const c = cenarioDeRecuperacao();
  c.recuperacao.abrirTurno('run-1');
  const rec = c.recuperacao.recuperar({turnKey: 'run-1', model: 'openai/gpt-6.2-astra'});
  const escolha = c.recuperacao.escolhaDoAluno();
  c.definir({model: 'xai/grok-4.7', effort: null, name: 'Grok 4.7'});
  c.buscarPadrao.resolver({model: 'opencode/deepseek-v4.1-flash-free', effort: null, name: 'DeepSeek'});
  await rec;
  await escolha;
  assert.deepEqual(c.aplicados, []);
  assert.equal(c.selecao().model, 'xai/grok-4.7');
  assert.deepEqual(c.avisos, []);
});

test('recuperação: escolha do aluno durante o POST do padrão não perde o aviso nem fica sobrescrita', async () => {
  const c = cenarioDeRecuperacao();
  const iniciouPost = adiado();
  const terminouPost = adiado();
  const recuperacao = criarRecuperacaoModelo({
    lerSelecao: () => c.selecao(),
    buscarPadrao: () => c.buscarPadrao.promessa,
    aplicarNaSessao: (modelo) => { c.aplicados.push(modelo); iniciouPost.resolver(null); return terminouPost.promessa; },
    definirSelecao: async (novo) => { c.definicoes.push(novo); c.definir(novo); },
    avisar: (info) => { c.avisos.push({...info, selecaoNoAviso: c.selecao()?.model}); },
  });
  recuperacao.abrirTurno('run-1');
  const rec = recuperacao.recuperar({turnKey: 'run-1', model: 'openai/gpt-6.2-astra'});
  c.buscarPadrao.resolver({model: 'opencode/deepseek-v4.1-flash-free', effort: null, name: 'DeepSeek'});
  await iniciouPost.promessa;
  /* A aluna escolhe durante o POST do padrão: a seleção nova espera a recuperação. */
  const escolha = recuperacao.escolhaDoAluno();
  const aluna = escolha.then(() => { c.definir({model: 'xai/grok-4.7', effort: null, name: 'Grok 4.7'}); });
  terminouPost.resolver(true);
  await rec;
  await aluna;
  assert.deepEqual(c.aplicados, ['opencode/deepseek-v4.1-flash-free']);
  assert.deepEqual(c.avisos, [{turnKey: 'run-1', aplicado: true, selecaoNoAviso: 'opencode/deepseek-v4.1-flash-free'}]);
  assert.equal(c.selecao().model, 'xai/grok-4.7');
});

test('recuperação: envio novo cancela o atraso e cada turno recupera uma vez', async () => {
  const c = cenarioDeRecuperacao();
  c.recuperacao.abrirTurno('run-1');
  const rec = c.recuperacao.recuperar({turnKey: 'run-1', model: 'openai/gpt-6.2-astra'});
  await c.recuperacao.recuperar({turnKey: 'run-1', model: 'openai/gpt-6.2-astra'});
  c.recuperacao.novaEntrega(); c.recuperacao.abrirTurno('run-2');
  c.buscarPadrao.resolver({model: 'opencode/deepseek-v4.1-flash-free', effort: null, name: 'DeepSeek'});
  await rec;
  assert.deepEqual(c.aplicados, []);
  assert.deepEqual(c.avisos, []);
  assert.equal(c.selecao().model, 'openai/gpt-6.2-astra');

  const d = cenarioDeRecuperacao();
  d.recuperacao.abrirTurno('run-9');
  const primeira = d.recuperacao.recuperar({turnKey: 'run-9', model: 'openai/gpt-6.2-astra'});
  const repetida = d.recuperacao.recuperar({turnKey: 'run-9', model: 'openai/gpt-6.2-astra'});
  d.buscarPadrao.resolver({model: 'opencode/deepseek-v4.1-flash-free', effort: null, name: 'DeepSeek'});
  await Promise.all([primeira, repetida]);
  assert.equal(d.avisos.length, 1);
  assert.deepEqual(d.aplicados, ['opencode/deepseek-v4.1-flash-free']);
});

test('recuperação: padrão igual ao recusado não é saída e POST recusado restaura a salva', async () => {
  const igual = cenarioDeRecuperacao();
  igual.recuperacao.abrirTurno('run-1');
  const rec1 = igual.recuperacao.recuperar({turnKey: 'run-1', model: 'openai/gpt-6.2-astra'});
  igual.buscarPadrao.resolver({model: 'openai/gpt-6.2-astra', effort: null, name: 'GPT'});
  await rec1;
  assert.deepEqual(igual.aplicados, []);
  assert.deepEqual(igual.definicoes, []);
  assert.deepEqual(igual.avisos, [{turnKey: 'run-1', aplicado: false, selecaoNoAviso: 'openai/gpt-6.2-astra'}]);

  const negado = cenarioDeRecuperacao();
  const recuperacao = criarRecuperacaoModelo({
    lerSelecao: () => negado.selecao(),
    buscarPadrao: () => negado.buscarPadrao.promessa,
    aplicarNaSessao: async () => false,
    definirSelecao: async (novo) => { negado.definicoes.push(novo); negado.definir(novo); },
    avisar: (info) => { negado.avisos.push({...info, selecaoNoAviso: negado.selecao()?.model}); },
  });
  recuperacao.abrirTurno('run-2');
  const rec2 = recuperacao.recuperar({turnKey: 'run-2', model: 'openai/gpt-6.2-astra'});
  negado.buscarPadrao.resolver({model: 'opencode/deepseek-v4.1-flash-free', effort: null, name: 'DeepSeek'});
  await rec2;
  assert.equal(negado.selecao().model, 'openai/gpt-6.2-astra');
  assert.deepEqual(negado.avisos, [{turnKey: 'run-2', aplicado: false, selecaoNoAviso: 'openai/gpt-6.2-astra'}]);
});

/* Medido com o OpenCode 2.6.7 sem rede: ele agenda novas tentativas por minutos e
   não falha o turno; e, sem alcançar a conta, diz que a credencial falta. */
test('sem rede, a primeira nova tentativa já avisa, sem fechar o turno', () => {
  const {eventos, tradutor} = tradutorComRegistro();
  tradutor.abrirTurno('run-rede', 'opencode-go/modelo');
  const tentar = (/** @type {string} */ message) => tradutor.receberSse('session.retry.scheduled', {sessionID: 'ses_1', attempt: 1, error: {type: 'provider.transport', message}});
  tentar('Overloaded');
  assert.equal(eventos.filter((e) => e.type === 'desk_retry').length, 0, 'servidor cheio não é falta de internet');
  tentar("Can't reach opencode.ai. Check the network connection. (getaddrinfo ENOTFOUND opencode.ai)");
  assert.equal(eventos.filter((e) => e.type === 'desk_retry').length, 1);
  assert.equal(eventos.some((e) => ['agent_settled', 'desk_error'].includes(e.type)), false);
});

test('sem rede, a credencial que falta não vira pedido de login', (t) => {
  const falta = {type: 'provider.auth', message: 'Missing auth credential: apiKey'};
  const falhar = () => {
    const {eventos, tradutor} = tradutorComRegistro();
    tradutor.abrirTurno('run-conta', 'opencode-go/modelo');
    tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: falta});
    return eventos;
  };
  assert.doesNotMatch(String(falhar().find((e) => e.type === 'desk_error')?.message), /opencode\.event\.network/, 'com rede, não é a internet');
  Object.defineProperty(globalThis.navigator, 'onLine', {value: false, configurable: true});
  t.after(() => { delete (/** @type {any} */ (globalThis.navigator)).onLine; });
  const semRede = falhar();
  assert.equal(semRede.some((e) => e.type === 'turn_mark'), false);
  assert.match(semRede.find((e) => e.type === 'desk_error')?.message, /opencode\.event\.network/);
});
