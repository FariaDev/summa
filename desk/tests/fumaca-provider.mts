/* Provedor de modelo falso da fumaça do OpenCode real (#529): um servidor
   HTTP local que fala o `/v1/chat/completions` no formato OpenAI, com SSE, e
   `/v1/models`. O OpenCode de verdade (a versão fixa de
   `src/tested-versions.json`) aponta para ele como provedor customizado do
   `opencode.json`; o que é real é tudo do OpenCode para dentro do app, e só a
   resposta do modelo é roteirizada.

   O roteiro padrão responde em texto e, quando o pedido é de quiz (o rascunho
   manda `{"section":…,"text":…}` no prompt), devolve o JSON que o cartão
   espera. Um teste que precisa de frase exata chama `roteirizar()`. */

import http from 'node:http';

/** Um pedido de modelo que chegou ao provedor, já normalizado. */
export interface PedidoDeModelo {
  /** O `model` que o OpenCode mandou no corpo; `''` quando veio vazio. */
  modelo: string;
  /** O texto de todas as mensagens `system`/`developer`, juntas. */
  sistema: string;
  /** A última mensagem `user`; é a fala do aluno, com o contexto que o app mandar. */
  fala: string;
  /** Os nomes das ferramentas oferecidas ao modelo. */
  ferramentas: string[];
}

/** @typedef {(pedido: PedidoDeModelo) => string | null} Roteiro */

/** Um provedor falso no ar. */
export interface ProvedorDeFumaca {
  /** `http://127.0.0.1:<porta>` — o que vai no `baseURL` do provider. */
  url: string;
  /** `url + '/v1'` — o prefixo que o `@ai-sdk/openai-compatible` pede. */
  baseURL: string;
  /** Todos os pedidos de modelo recebidos, na ordem. */
  pedidos: PedidoDeModelo[];
  /** Troca a resposta: devolver `null` cai no roteiro padrão. */
  roteirizar: (roteiro: Roteiro | null) => void;
  /** Fecha o servidor e as conexões vivas. */
  fechar: () => Promise<void>;
}

const MODELOS_PADRAO = Object.freeze(['fumaca-1', 'fumaca-2']);

/** O JSON que o quiz e a prova do capítulo esperam (`normalizeQuiz`). */
export function quizDaFumaca(numero: number): string {
  return JSON.stringify({
    question: `Pergunta de fumaça ${numero}: qual alternativa veio do provedor falso?`,
    options: [{label: 'A resposta certa'}, {label: 'Uma equação'}],
    correctAnswer: 'A resposta certa',
    explanation: 'Roteiro determinístico do provedor de fumaça.',
  });
}

/** Junta o texto de uma mensagem no formato OpenAI (string ou partes). */
function textoDaMensagem(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => (part && typeof part === 'object' && typeof (part as {text?: unknown}).text === 'string'
      ? (part as {text: string}).text
      : ''))
    .join('');
}

/** Extrai do corpo as três coisas que o roteiro olha, sem confiar no formato. */
function lerPedido(body: unknown): PedidoDeModelo {
  const source = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const messages = Array.isArray(source.messages) ? source.messages : [];
  const sistemas: string[] = [];
  let fala = '';
  for (const item of messages) {
    if (!item || typeof item !== 'object') continue;
    const message = item as Record<string, unknown>;
    const role = String(message.role || '');
    if (role === 'system' || role === 'developer') sistemas.push(textoDaMensagem(message.content));
    if (role === 'user') fala = textoDaMensagem(message.content);
  }
  const tools = Array.isArray(source.tools) ? source.tools : [];
  return {
    modelo: typeof source.model === 'string' ? source.model : '',
    sistema: sistemas.join('\n'),
    fala,
    ferramentas: tools.map((tool) => {
      const item = tool && typeof tool === 'object' ? tool as Record<string, unknown> : {};
      const fn = item.function && typeof item.function === 'object' ? item.function as Record<string, unknown> : {};
      return String(fn.name || item.name || '');
    }).filter(Boolean),
  };
}

/** O pedido é um rascunho de quiz/prova? O contexto do host chega em JSON. */
function ehRascunhoDeQuiz(pedido: PedidoDeModelo): boolean {
  return /"section"\s*:/.test(pedido.fala) || /Retorne somente JSON|Return only JSON/i.test(pedido.sistema);
}

/** A primeira linha útil da fala; o tutor do livro manda contexto depois dela. */
function primeiraLinha(texto: string): string {
  const linha = texto.replace(/^\[\[mesa-livro:[^\]]*\]\]\n/, '').split('\n').find((item) => item.trim());
  return (linha || '').trim().slice(0, 160);
}

/** Resposta padrão determinística: eco curto da fala; quiz no rascunho. */
function respostaPadrao(pedido: PedidoDeModelo, numeroDoQuiz: number): string {
  if (ehRascunhoDeQuiz(pedido)) return quizDaFumaca(numeroDoQuiz);
  return `Resposta de fumaça: ${primeiraLinha(pedido.fala) || 'sem fala'}`;
}

/** Um pedaço do stream no formato `chat.completion.chunk`. */
function pedaco(delta: Record<string, unknown>, finish: string | null = null): string {
  return `data: ${JSON.stringify({
    id: 'chatcmpl-fumaca',
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'fumaca-1',
    choices: [{index: 0, delta, finish_reason: finish}],
  })}\n\n`;
}

/** O SSE que o `@ai-sdk/openai-compatible` consome: texto em pedaços e o fim. */
function streamDeTexto(texto: string): string {
  const partes: string[] = [pedaco({role: 'assistant'})];
  for (let inicio = 0; inicio < texto.length; inicio += 24) {
    partes.push(pedaco({content: texto.slice(inicio, inicio + 24)}));
  }
  partes.push(pedaco({}, 'stop'), 'data: [DONE]\n\n');
  return partes.join('');
}

/** Lista de modelos no formato do `GET /v1/models`. */
function listaDeModelos(modelos: readonly string[]): string {
  return JSON.stringify({object: 'list', data: modelos.map((id) => ({id, object: 'model', owned_by: 'fumaca'}))});
}

/**
 * Sobe o provedor falso numa porta efêmera de 127.0.0.1.
 * @param {{modelos?: readonly string[], roteiro?: Roteiro | null}} [options]
 * @returns {Promise<ProvedorDeFumaca>}
 * @example const provider = await createProvedorDeFumaca(); provider.baseURL // 'http://127.0.0.1:61234/v1'
 */
export async function createProvedorDeFumaca({modelos = MODELOS_PADRAO, roteiro = null}: {modelos?: readonly string[], roteiro?: Roteiro | null} = {}): Promise<ProvedorDeFumaca> {
  const pedidos: PedidoDeModelo[] = [];
  let roteiroAtual: Roteiro | null = roteiro;
  let pedidosDeQuiz = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const caminho = String(req.url || '').split('?')[0];
      if (caminho.endsWith('/models')) {
        res.writeHead(200, {'content-type': 'application/json'});
        res.end(listaDeModelos(modelos));
        return;
      }
      if (!caminho.endsWith('/chat/completions')) {
        res.writeHead(404, {'content-type': 'application/json'});
        res.end(JSON.stringify({error: {message: `rota desconhecida: ${caminho}`}}));
        return;
      }
      let parsed: unknown = {};
      try { parsed = JSON.parse(body || '{}'); } catch {
        res.writeHead(400, {'content-type': 'application/json'});
        res.end(JSON.stringify({error: {message: 'corpo JSON inválido'}}));
        return;
      }
      const pedido = lerPedido(parsed);
      pedidos.push(pedido);
      const doRoteiro = roteiroAtual ? roteiroAtual(pedido) : null;
      if (doRoteiro === null && ehRascunhoDeQuiz(pedido)) pedidosDeQuiz += 1;
      const texto = doRoteiro === null ? respostaPadrao(pedido, pedidosDeQuiz) : doRoteiro;
      res.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive'});
      res.end(streamDeTexto(texto));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  /* `unref`: um teste que esquece o `fechar()` não segura o processo do Node
     aberto (o corredor mataria por prazo). */
  server.unref();
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    baseURL: `http://127.0.0.1:${port}/v1`,
    pedidos,
    roteirizar: (novo) => { roteiroAtual = novo; },
    fechar: () => new Promise<void>((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}
