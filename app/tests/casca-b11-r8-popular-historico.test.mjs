// @ts-check
/* R8-followup (revisão geral B.11): popular o registro de mídia do
   histórico ao abrir a conversa. A fiel markeriza o payload no
   `pi-connect`/`initialData` (`historyMedia.markerize`,
   `desk/tutor-session-ipc.cjs:81` / `desk/course-state-host.cjs:243`) e
   o `read` resolve no registro em memória; o porte entregava a imagem
   inline pelo conversor e ninguém gravava o `history-media.json` que a
   R8 lê. Aqui o caminho real importável roda com fakes nomeados:
   `criarMetodosTutor.connect/openSession` (apoio-shim) com o
   `criarMarkerizadorHistorico` (midia-shim) fiado como no shim-boot, um
   invoke fake que persiste o registro como o Rust (`midia.rs`, provado
   no `cargo test`) e o `historyMediaRead` real resolvendo os mesmos
   bytes do arquivo gravado na abertura. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {criarMarkerizadorHistorico, criarMetodosMidia} from '../casca-real/midia-shim.mjs';

const RAIZ = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-r8-popular-'));
const SESSAO = 'tutor/ses_local_1';

/** Base64 de um rótulo sintético (os bytes crus da "imagem" do teste). @param {string} rotulo @returns {string} */
const base64De = (rotulo) => Buffer.from(rotulo).toString('base64');
/** A data URL que o markerize monta da parte `data`. @param {string} rotulo @returns {string} */
const dataUrlDe = (rotulo) => `data:image/png;base64,${base64De(rotulo)}`;
/** O id pela fórmula fiel, computado aqui com o crypto do Node (oráculo independente do WebCrypto do shim). @param {string} sessao @param {string} dataUrl @returns {string} */
function idEsperado(sessao, dataUrl) {
  const hex = createHash('sha256').update(`${sessao}\0image\0`).update(dataUrl).digest('hex');
  return `hm-${hex.slice(0, 32)}`;
}

/* ---- Fakes nomeados: invoke da pasta isolada (loja + registro) ---- */

/** Espelho do par Rust gravar/lêr do registro: o array de entradas vira o mapa `history-media.json`; a leitura recusa id fora do mapa. */
class InvokeRegistroFake {
  constructor() {
    /** @type {Map<string, string>} */
    this.loja = new Map();
    /** @type {Array<[string, any]>} */
    this.comandos = [];
    /** @type {Error | null} */
    this.falharGravar = null;
    /** @type {Map<string, string>} descritores nativos da conversa principal */
    this.conversas = new Map();
    /** @type {Record<string, any>} estado.json (desk.json fiel) */
    this.estado = {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: '', courseStates: {}};
  }

  /** @param {string} comando @param {any} args @returns {Promise<any>} */
  async invoke(comando, args) {
    this.comandos.push([comando, args]);
    if (comando === 'casca_estudo_ler') return this.loja.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { this.loja.set(args.nome, args.texto); return undefined; }
    if (comando === 'casca_gravar_estado') { this.estado = JSON.parse(args.estadoJson); return undefined; }
    if (comando === 'casca_conversa_ler') return this.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      this.conversas.set(nome, String(args.texto || ''));
      return path.join(RAIZ, 'conversations', nome);
    }
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-r8/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_midia_historico_gravar') {
      if (this.falharGravar) throw this.falharGravar;
      const entradas = JSON.parse(args.entradasJson);
      // Como o `gravar_midia_historico` do Rust: o id vira a chave do mapa
      // e só os campos da forma fiel persistem.
      const registro = Object.fromEntries(entradas.map((/** @type {any} */ e) => [e.id, {
        kind: e.kind, mime: e.mime, bytes: e.bytes,
        ...(e.width ? {width: e.width} : {}), ...(e.height ? {height: e.height} : {}),
        ...(e.kind === 'image' ? {dataUrl: e.dataUrl} : {text: e.text}),
      }]));
      fs.writeFileSync(path.join(RAIZ, 'history-media.json'), JSON.stringify(registro));
      return entradas.length;
    }
    if (comando === 'casca_midia_historico_ler') {
      const registro = JSON.parse(fs.readFileSync(path.join(RAIZ, 'history-media.json'), 'utf8'));
      const entrada = registro[args.id];
      if (!entrada) throw new Error(`history-media-read: recebido id ${JSON.stringify(args.id)}; esperado id de mídia do registro do histórico.`);
      const {kind, mime, bytes, width, height, dataUrl, text} = entrada;
      return {id: args.id, kind, mime, bytes, ...(width ? {width} : {}), ...(height ? {height} : {}), ...(kind === 'image' ? {dataUrl} : {text})};
    }
    return undefined;
  }

  /** O `desk` de mídia real sobre este invoke (o caminho da leitura). */
  deskMidia() {
    return criarMetodosMidia({
      invoke: (/** @type {string} */ c, /** @type {any} */ a) => this.invoke(c, a),
      registrarReal: () => {}, dirCasca: () => RAIZ,
    });
  }
}

/**
 * Uma carga do servidor com `n` imagens marcadas de leitura de PDF (o
 * conversor as emite como mensagens próprias de imagem do assistente).
 * @param {number} n @returns {any}
 */
function cargaComImagens(n) {
  const itens = [{id: 'm0', type: 'user', text: 'veja as paginas', time: {created: 1}}];
  for (let i = 0; i < n; i += 1) {
    itens.push({
      id: `m${i + 1}`, type: 'assistant', time: {created: 10 + i},
      content: [
        {type: 'text', text: `resposta ${i}`},
        {type: 'tool', id: `call${i}`, name: 'mesa_ler_pdf', state: {
          status: 'completed',
          input: {pagina: i + 1, caminho: '/tmp/aula.pdf', marcas: [{x: i}]},
          content: [{type: 'image', data: base64De(`imagem-${i}`), mimeType: 'image/png', page: i + 1, file: 'aula.pdf'}],
        }},
      ],
    });
  }
  return {status: 200, payload: {data: itens}};
}

/**
 * O tutor real (`criarMetodosTutor`) com fakes nomeados e o markerize
 * fiado como no shim-boot: gravarRegistro → comando Rust (fake acima).
 * @param {InvokeRegistroFake} invokeFake @param {number} imagens
 */
function tutorParaTeste(invokeFake, imagens) {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const metodos = criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: (/** @type {string} */ nome, /** @type {any} */ detalhe) => chamadas.push([nome, detalhe]),
    stubNomeado: () => async () => undefined,
    garantirTutor: async () => {},
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
      if (metodo === 'GET' && rota.includes('/message')) return cargaComImagens(imagens);
      if (metodo === 'POST' && rota.endsWith('/api/session')) return {status: 200, payload: {data: {id: corpo?.id || 'ses_local_1'}}};
      return {status: 200, payload: {}};
    },
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {aguardarAceite: () => {}, recusar: () => {}, abrirTurno: () => {}, ocupado: () => false, compactando: () => false},
    emitirParaRenderer: () => {},
    invoke: (/** @type {string} */ c, /** @type {any} */ a) => invokeFake.invoke(c, a),
    lerEstado: () => invokeFake.estado,
    aplicarEstado: (/** @type {Record<string, any>} */ patch) => { invokeFake.estado = {...invokeFake.estado, ...patch}; },
    gravarEstado: async () => {},
    tutorBinario: () => '', dirCasca: () => RAIZ,
    sessaoAtualTutor: async () => null, trocarSessaoAtual: () => {}, capasDeSessao: () => [],
    markerizarHistorico: criarMarkerizadorHistorico({
      gravarRegistro: async (entradas) => await invokeFake.invoke('casca_midia_historico_gravar', {dirCasca: RAIZ, entradasJson: JSON.stringify(entradas)}),
      registrarReal: () => {},
      registrarChamada: (/** @type {string} */ nome, /** @type {any} */ detalhe) => chamadas.push([nome, detalhe]),
    }),
  });
  return {metodos, chamadas};
}

/** As partes de imagem de um payload de mensagens. @param {any[]} mensagens @returns {any[]} */
const partesDeImagem = (mensagens) => mensagens.flatMap((m) => (m.content || []).filter((/** @type {any} */ p) => p.type === 'image'));

test('R8-popular: connect markeriza a imagem, popula o registro no formato fiel e a leitura resolve os mesmos bytes', async () => {
  const invokeFake = new InvokeRegistroFake();
  const {metodos} = tutorParaTeste(invokeFake, 1);
  const carga = await metodos.connect();

  const imagens = partesDeImagem(carga.messages);
  assert.equal(imagens.length, 1);
  const parte = imagens[0];
  const id = idEsperado(carga.session, dataUrlDe('imagem-0'));
  assert.equal(parte.data, undefined, 'o base64 não atravessa no payload de abertura');
  assert.equal(parte.historyMedia.id, id, 'o id é o sha256(session\\0image\\0dataUrl) fiel');
  assert.match(parte.url, new RegExp(`^mesa-history-media:${id}\\?b=8&m=image%2Fpng$`));
  assert.deepEqual({kind: parte.historyMedia.kind, mime: parte.historyMedia.mime, bytes: parte.historyMedia.bytes}, {kind: 'image', mime: 'image/png', bytes: 8});
  assert.match(String(parte.source), /^mesa-pdf-mark:1:aula\.pdf#call=call0$/, 'o rótulo da marca sobrevive');
  assert.ok(!JSON.stringify(carga.messages).includes(base64De('imagem-0')), 'nenhum base64 inline no payload');

  const registro = JSON.parse(fs.readFileSync(path.join(RAIZ, 'history-media.json'), 'utf8'));
  assert.deepEqual(registro, {[id]: {kind: 'image', mime: 'image/png', bytes: 8, dataUrl: dataUrlDe('imagem-0')}}, 'o registro em disco é a forma do HistoryMediaEntry fiel (sem session)');

  const lida = await invokeFake.deskMidia().historyMediaRead(id);
  assert.equal(lida.dataUrl, dataUrlDe('imagem-0'), 'casca_midia_historico_ler resolve os mesmos bytes gravados na abertura');
  assert.equal(lida.bytes, 8);
});

test('R8-popular: trocar de conversa substitui o registro — o id anterior não resolve mais (reset fiel)', async () => {
  const invokeFake = new InvokeRegistroFake();
  const U1 = '11111111-1111-4111-8111-111111111111';
  const U2 = '22222222-2222-4222-8222-222222222222';
  const caminho1 = path.join(RAIZ, 'conversations', `opencode-${U1}.json`);
  const caminho2 = path.join(RAIZ, 'conversations', `opencode-${U2}.json`);
  const descritor = (/** @type {string} */ id, /** @type {string} */ ses) => JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: ses, nativeEstablished: true,
    courseId: 'curso-b1', started: 1, preview: '', messages: [],
  });
  invokeFake.conversas.set(`opencode-${U1}.json`, descritor(U1, 'ses_local_1'));
  invokeFake.conversas.set(`opencode-${U2}.json`, descritor(U2, 'ses_local_2'));
  invokeFake.estado = {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: caminho1,
    courseStates: {'curso-b1': {session: caminho1, sessions: [
      {path: caminho1, started: 1, preview: ''},
      {path: caminho2, started: 2, preview: ''},
    ]}},
  };
  const {metodos} = tutorParaTeste(invokeFake, 1);
  const primeira = await metodos.connect();
  const idPrimeira = partesDeImagem(primeira.messages)[0].historyMedia.id;
  assert.equal(idPrimeira, idEsperado(caminho1, dataUrlDe('imagem-0')));

  const aberta = await metodos.openSession(caminho2);
  const idSegunda = partesDeImagem(aberta.messages)[0].historyMedia.id;
  assert.equal(idSegunda, idEsperado(caminho2, dataUrlDe('imagem-0')), 'a mesma imagem em outra conversa é outro id opaco');
  await assert.rejects(
    () => invokeFake.deskMidia().historyMediaRead(idPrimeira),
    /registro do histórico/,
    'o id da conversa que saiu não resolve, como no read fiel',
  );
  const lida = await invokeFake.deskMidia().historyMediaRead(idSegunda);
  assert.equal(lida.dataUrl, dataUrlDe('imagem-0'));

  // Reabrir a primeira conversa devolve o mesmo id (estável entre aberturas).
  const reaberta = await metodos.openSession(caminho1);
  assert.equal(partesDeImagem(reaberta.messages)[0].historyMedia.id, idPrimeira);
});

test('R8-popular: sem a dependência markerizarHistorico, o payload segue inline (harnesses antigos intactos)', async () => {
  fs.rmSync(path.join(RAIZ, 'history-media.json'), {force: true});
  const invokeFake = new InvokeRegistroFake();
  const metodos = criarMetodosTutor({
    tutorLigado: () => true, registrarReal: () => {}, registrarChamada: () => {},
    stubNomeado: () => async () => undefined, garantirTutor: async () => {},
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
      if (metodo === 'GET' && rota.includes('/message')) return cargaComImagens(1);
      if (metodo === 'POST' && rota.endsWith('/api/session')) return {status: 200, payload: {data: {id: corpo?.id || 'ses_local_1'}}};
      return {status: 200, payload: {}};
    },
    lerCatalogoTutor: async () => [], selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {}, niveisTutor: () => [], estadoTutor: () => ({}),
    usoTutor: async () => null, metaTutor: () => ({}),
    tradutorTutor: {aguardarAceite: () => {}, recusar: () => {}, abrirTurno: () => {}, ocupado: () => false, compactando: () => false},
    emitirParaRenderer: () => {},
    invoke: (/** @type {string} */ c, /** @type {any} */ a) => invokeFake.invoke(c, a),
    lerEstado: () => invokeFake.estado,
    aplicarEstado: (/** @type {Record<string, any>} */ patch) => { invokeFake.estado = {...invokeFake.estado, ...patch}; },
    gravarEstado: async () => {},
    tutorBinario: () => '', dirCasca: () => RAIZ,
    sessaoAtualTutor: async () => null, trocarSessaoAtual: () => {}, capasDeSessao: () => [],
  });
  const carga = await metodos.connect();
  assert.equal(partesDeImagem(carga.messages)[0].data, base64De('imagem-0'), 'o comportamento anterior fica sem a fiação');
  assert.equal(fs.existsSync(path.join(RAIZ, 'history-media.json')), false, 'nada é gravado sem o markerize');
});

test('R8-popular: o corte fiel mantém só as 6 últimas mensagens com imagem; a fonte não é mutada', async () => {
  const invokeFake = new InvokeRegistroFake();
  const {metodos} = tutorParaTeste(invokeFake, 8);
  const carga = await metodos.connect();
  const imagens = partesDeImagem(carga.messages);
  assert.equal(imagens.length, 6, 'a tela recebe no máximo 6 mensagens com imagem');
  const registro = JSON.parse(fs.readFileSync(path.join(RAIZ, 'history-media.json'), 'utf8'));
  assert.equal(Object.keys(registro).length, 6, 'as cortadas nem entram no registro, como no host fiel');
  assert.ok(imagens.every((p) => p.historyMedia?.id), 'toda imagem restante é marcador');
});

test('R8-popular: markerize unitário — formas data/url, dimensões, ausente/recusada intactas, papel e toolCall intactos', async () => {
  /** @type {Array<Record<string, unknown>>} */
  let gravadas = [];
  const markerizar = criarMarkerizadorHistorico({
    gravarRegistro: async (entradas) => { gravadas = entradas; },
  });
  const mensagens = [
    {role: 'user', content: [
      {type: 'text', text: 'pergunta'},
      {type: 'image', data: base64De('foto-usuario'), mimeType: 'image/png', width: 640, height: 480, source: 'foto.png'},
    ]},
    {role: 'assistant', content: [
      {type: 'image', url: dataUrlDe('foto-url'), width: 10},
      {type: 'image', url: 'https://fora.example/x.png', source: 'externa.png'},
      {type: 'image', data: ''},
      {type: 'toolCall', id: 'c1', result: 'resultado inline'},
    ]},
    {role: 'toolResult', content: [{type: 'text', text: 'saida longa'.repeat(3000)}]},
  ];
  const antes = JSON.stringify(mensagens);
  const marcadas = await markerizar(mensagens, 'sessao-x');
  assert.equal(JSON.stringify(mensagens), antes, 'a fonte convertida nunca é mutada');

  const fotoUsuario = marcadas[0].content[1];
  assert.equal(fotoUsuario.historyMedia.id, idEsperado('sessao-x', dataUrlDe('foto-usuario')));
  assert.equal(fotoUsuario.historyMedia.width, 640);
  assert.equal(fotoUsuario.historyMedia.height, 480);
  assert.equal(fotoUsuario.source, 'foto.png');

  const assistente = marcadas[1].content;
  assert.equal(assistente[0].historyMedia.id, idEsperado('sessao-x', dataUrlDe('foto-url')), 'a forma url data:image markeriza igual');
  assert.equal(assistente[0].historyMedia.width, undefined, 'dimensão sem par não entra no marcador');
  assert.deepEqual(assistente[1], mensagens[1].content[1], 'imagem sem byte inline fica intacta (recusada como no fiel)');
  assert.deepEqual(assistente[2], mensagens[1].content[2], 'data vazio fica intacto');
  assert.deepEqual(assistente[3], mensagens[1].content[3], 'toolCall inline do conversor fica intacto nesta fatia');
  assert.deepEqual(marcadas[2], mensagens[2], 'toolResult não é payload do porte; texto longo segue inline (DECISÃO da fatia)');

  assert.equal(gravadas.length, 2);
  assert.deepEqual(gravadas.map((e) => e.id).sort(), [idEsperado('sessao-x', dataUrlDe('foto-url')), idEsperado('sessao-x', dataUrlDe('foto-usuario'))].sort());
});

test('R8-popular: falha ao gravar devolve o payload original inline e loga nomeado (nunca marcador sem registro)', async () => {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const markerizar = criarMarkerizadorHistorico({
    gravarRegistro: async () => { throw new Error('disco cheio de mentira'); },
    registrarChamada: (/** @type {string} */ nome, /** @type {any} */ detalhe) => chamadas.push([nome, detalhe]),
  });
  const mensagens = [{role: 'assistant', content: [{type: 'image', data: base64De('x'), mimeType: 'image/png'}]}];
  const marcadas = await markerizar(mensagens, 'sessao-x');
  assert.deepEqual(marcadas, mensagens, 'o payload segue inline como antes');
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0][0], 'midiaHistorico.gravar');
  assert.match(String(chamadas[0][1]), /disco cheio de mentira/);
});

test('R8-popular: sessão vazia devolve o corte sem marcadores e limpa o registro, como o fiel', async () => {
  /** @type {any[]} */
  let gravadas = [{}];
  const markerizar = criarMarkerizadorHistorico({gravarRegistro: async (entradas) => { gravadas = entradas; }});
  const mensagens = Array.from({length: 8}, (_, i) => ({
    role: 'assistant', content: [{type: 'image', data: base64De(`s-${i}`), mimeType: 'image/png'}],
  }));
  const marcadas = await markerizar(mensagens, '');
  assert.equal(partesDeImagem(marcadas).length, 6, 'o corte das 6 últimas vale mesmo sem sessão');
  assert.ok(partesDeImagem(marcadas).every((p) => p.data), 'sem marcador quando não há sessão');
  assert.deepEqual(gravadas, [], 'o registro é substituído pelo vazio');
});

test('R8-popular: fixture encerrada limpa a raiz isolada', () => {
  fs.rmSync(RAIZ, {recursive: true, force: true});
  assert.equal(fs.existsSync(RAIZ), false);
});
