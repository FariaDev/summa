// @ts-check
/* Anexos da conversa fora do descritor, espelho de
   `src/agents/conversation-attachments.cjs` da fiel 1.5.3: cada imagem em
   base64 vira um arquivo endereçado por conteúdo em
   `conversations/attachments/<opencode|claude>-<uuid>/<sha256>.<ext>` e a
   mensagem guarda `{type:'image', attachment, mimeType, source?, bytes}`.
   O descritor antigo com `data` inline continua abrindo; a gravação seguinte
   externaliza as imagens e a leitura resolve de volta (`resolveMessages`):
   arquivo ausente vira `[imagem indisponível]`, nunca derruba a abertura.
   A escrita do arquivo mora no comando Rust `casca_conversa_anexo_gravar`;
   a leitura usa o `casca_legado_ler_base64` já existente. */

import {esquecerSessaoPendenteDaConversa, naFilaDaConversa} from './fila-conversa.mjs';

const ANEXO_EXTENSAO_POR_MIME = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
});
const ANEXO_NOME_RE = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/;
const ANEXO_IMAGEM_AUSENTE = '[imagem indisponível]';
const ANEXO_MAX_BYTES = 8 * 1024 * 1024;

/** Bytes de um base64; inválido ou vazio vira array vazio (o `if (!bytes.length)` fiel). @param {unknown} texto @returns {Uint8Array} */
function bytesDeBase64(texto) {
  if (typeof texto !== 'string') return new Uint8Array(0);
  const limpo = texto.replace(/\s+/g, '');
  if (!limpo) return new Uint8Array(0);
  /** @type {string} */
  let binario;
  try { binario = atob(limpo); } catch { return new Uint8Array(0); }
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/* A imagem do turno aberto passa por aqui a cada gravação parcial: a parte já
   gravada nesta conversa devolve a mesma referência, sem refazer base64 e hash. */
/** @type {WeakMap<object, {nomeConversa: string, referencia: Record<string, any>}>} */
const partesGravadas = new WeakMap();

/** @param {Uint8Array} bytes @returns {string} */
function base64DeBytes(bytes) {
  /** @type {string[]} */
  const partes = [];
  for (let i = 0; i < bytes.length; i += 0x8000) {
    partes.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
  }
  return btoa(partes.join(''));
}

/** Extensão pelo mimeType, como `extensionOf` fiel (desconhecido -> bin). @param {unknown} mimeType @returns {string} */
function extensaoDoMime(mimeType) {
  const chave = String(mimeType || '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(ANEXO_EXTENSAO_POR_MIME, chave)
    ? ANEXO_EXTENSAO_POR_MIME[/** @type {keyof typeof ANEXO_EXTENSAO_POR_MIME} */ (chave)] : 'bin';
}

/** Nome endereçado por conteúdo: sha256 dos bytes + extensão do mimeType. @param {Uint8Array} bytes @param {unknown} mimeType @returns {Promise<string>} */
async function nomeDeAnexoDaImagem(bytes, mimeType) {
  const resumo = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(resumo)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex}.${extensaoDoMime(mimeType)}`;
}

/**
 * `externalizeMessages` fiel: troca cada `data` base64 por um arquivo de
 * anexo e devolve a referência `{type:'image', attachment, mimeType, source?, bytes}`.
 * Devolve a MESMA lista quando não há imagem inline (barato no caminho
 * quente) e uma cópia nova quando migra; a entrada não é alterada.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} nomeConversa nome gerenciado `<engine>-<uuid>.json`
 * @param {any[]} mensagens
 * @returns {Promise<any[]>}
 */
export async function externalizarMensagensDaConversa(invoke, nomeConversa, mensagens) {
  if (!Array.isArray(mensagens)) return mensagens;
  let mudou = false;
  const saida = [];
  for (const mensagem of mensagens) {
    if (!mensagem || typeof mensagem !== 'object' || !Array.isArray(mensagem.content)) { saida.push(mensagem); continue; }
    let conteudoMudou = false;
    const conteudo = [];
    for (const parte of mensagem.content) {
      if (!parte || typeof parte !== 'object' || parte.type !== 'image' || typeof parte.data !== 'string' || !parte.data) {
        conteudo.push(parte);
        continue;
      }
      const gravada = partesGravadas.get(parte);
      if (gravada?.nomeConversa === nomeConversa) { conteudo.push({...gravada.referencia}); conteudoMudou = true; continue; }
      const bytes = bytesDeBase64(parte.data);
      if (!bytes.length || bytes.length > ANEXO_MAX_BYTES) { conteudo.push(parte); continue; }
      const mimeType = typeof parte.mimeType === 'string' && parte.mimeType ? parte.mimeType : 'image/png';
      const attachment = await nomeDeAnexoDaImagem(bytes, mimeType);
      const gravado = await invoke('casca_conversa_anexo_gravar', {
        nome: nomeConversa, anexo: attachment, base64: base64DeBytes(bytes),
      });
      if (typeof gravado !== 'string' || !gravado) {
        throw Error(`anexo da conversa ${nomeConversa}: comando casca_conversa_anexo_gravar devolveu ${JSON.stringify(gravado)} para ${attachment}; esperado o caminho do arquivo gravado.`);
      }
      /** @type {Record<string, any>} */
      const proxima = {type: 'image', attachment, mimeType};
      if (typeof parte.source === 'string' && parte.source) proxima.source = parte.source;
      proxima.bytes = bytes.length;
      partesGravadas.set(parte, {nomeConversa, referencia: {...proxima}});
      conteudo.push(proxima);
      conteudoMudou = true;
    }
    if (!conteudoMudou) { saida.push(mensagem); continue; }
    mudou = true;
    saida.push({...mensagem, content: conteudo});
  }
  return mudou ? saida : mensagens;
}

/**
 * Prepara base/patch de `atualizarConversaNativa` para a gravação: externaliza
 * as imagens inline do patch (depois da validação do lojista, sem escrever
 * arquivo de patch inválido) ou, num patch sem `messages`, migra as imagens
 * inline já existentes no descritor (como `conversations.cjs:366`), sem
 * transformar o patch em gravação de `messages` (o sidecar pendente fica).
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} nomeConversa
 * @param {Record<string, any>} base descritor atual (já com o patch do turno)
 * @param {unknown} patch
 * @param {(mensagem: unknown) => boolean} [mensagemValida]
 * @returns {Promise<{base: Record<string, any>, patch: unknown}>}
 */
export async function prepararPatchComAnexos(invoke, nomeConversa, base, patch, mensagemValida) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {base, patch};
  const p = /** @type {Record<string, any>} */ (patch);
  if (Object.hasOwn(p, 'messages')) {
    if (!Array.isArray(p.messages)) return {base, patch};
    if (typeof mensagemValida === 'function' && !p.messages.every(mensagemValida)) return {base, patch};
    const messages = await externalizarMensagensDaConversa(invoke, nomeConversa, p.messages);
    return {base, patch: messages === p.messages ? patch : {...p, messages}};
  }
  if (!Array.isArray(base?.messages)) return {base, patch};
  const messages = await externalizarMensagensDaConversa(invoke, nomeConversa, base.messages);
  return messages === base.messages ? {base, patch} : {base: {...base, messages}, patch};
}

/**
 * `resolveMessages` fiel: referência de anexo vira `{type:'image', data,
 * mimeType, source?}` lido de `conversations/attachments/<conversa>/<arquivo>`;
 * `data` inline antigo fica como está e anexo inválido/ausente vira
 * `{type:'text', text:'[imagem indisponível]'}`.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} nomeConversa
 * @param {any[]} mensagens
 * @returns {Promise<any[]>}
 */
export async function resolverMensagensDaConversa(invoke, nomeConversa, mensagens) {
  if (!Array.isArray(mensagens)) return mensagens;
  const idConversa = typeof nomeConversa === 'string' && nomeConversa.endsWith('.json')
    ? nomeConversa.slice(0, -'.json'.length) : String(nomeConversa || '');
  let mudou = false;
  const saida = [];
  for (const mensagem of mensagens) {
    if (!mensagem || typeof mensagem !== 'object' || !Array.isArray(mensagem.content)) { saida.push(mensagem); continue; }
    let conteudoMudou = false;
    const conteudo = [];
    for (const parte of mensagem.content) {
      if (!parte || typeof parte !== 'object' || parte.type !== 'image') { conteudo.push(parte); continue; }
      if (typeof parte.data === 'string' && parte.data) { conteudo.push(parte); continue; }
      if (typeof parte.attachment !== 'string' || !parte.attachment) { conteudo.push(parte); continue; }
      /** @type {string | null} */
      let dados = null;
      if (ANEXO_NOME_RE.test(parte.attachment)) {
        try {
          const lido = await invoke('casca_legado_ler_base64', {relativo: `conversations/attachments/${idConversa}/${parte.attachment}`});
          dados = typeof lido === 'string' && lido ? lido : null;
        } catch { dados = null; }
      }
      conteudoMudou = true;
      if (!dados) { conteudo.push({type: 'text', text: ANEXO_IMAGEM_AUSENTE}); continue; }
      /** @type {Record<string, any>} */
      const resolvida = {
        type: 'image', data: dados,
        mimeType: typeof parte.mimeType === 'string' && parte.mimeType ? parte.mimeType : 'image/png',
      };
      if (typeof parte.source === 'string' && parte.source) resolvida.source = parte.source;
      conteudo.push(resolvida);
    }
    if (!conteudoMudou) { saida.push(mensagem); continue; }
    mudou = true;
    saida.push({...mensagem, content: conteudo});
  }
  return mudou ? saida : mensagens;
}

/** O trecho citado do PDF abre a mensagem com ">": o nome da sessão é a pergunta, não ele. @param {string} texto */
function semCitacao(texto) {
  const pergunta = texto.replace(/^(?:[ \t]*>[^\n]*(?:\n|$)|\s*\n)+/, '').trim();
  return pergunta || texto.replace(/^[ \t]*>[ \t]?/gm, '').trim();
}

/**
 * `previewOf` fiel (`native-persistence.cjs:21-27`): a prévia guardada manda;
 * sem ela, a primeira fala do aluno cortada em 160 caracteres.
 * @param {unknown} mensagens @param {unknown} previaAtual
 * @returns {string}
 */
export function previaDaConversaNativa(mensagens, previaAtual) {
  if (typeof previaAtual === 'string' && previaAtual) return previaAtual;
  const primeira = (Array.isArray(mensagens) ? mensagens : []).find((item) => item?.role === 'user');
  const parte = Array.isArray(primeira?.content) ? primeira.content.find((item) => item?.type === 'text') : null;
  return parte && typeof parte === 'object' && 'text' in parte ? semCitacao(String(parte.text)).slice(0, 160) : '';
}

const CONVERSA_NOME_RE = /^(?:opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/;
const CONVERSA_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * `removeConversation` fiel (`conversation-attachments.cjs:274-296`, exposto
 * como `conversations.removeNativeConversation`): apaga o descritor, o sidecar
 * `.turn` e a pasta de anexos DAQUELA conversa via comando Rust, que só apaga
 * dentro de `conversations/` e de `conversations/attachments/<id>/`. Nome fora
 * de `<engine>-<uuid>.json` é recusado antes de virar caminho.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {unknown} idOuNome UUID ou `<engine>-<uuid>.json`
 * @returns {Promise<{descriptor: boolean, attachments: boolean}>}
 */
export async function removerConversaNativa(invoke, idOuNome) {
  const nome = typeof idOuNome === 'string' && CONVERSA_UUID_RE.test(idOuNome) ? `opencode-${idOuNome}.json` : idOuNome;
  if (typeof nome !== 'string' || !CONVERSA_NOME_RE.test(nome)) {
    throw Error(`conversa nativa: recebido ${JSON.stringify(idOuNome)}; esperado UUID ou (opencode|claude)-<uuid>.json.`);
  }
  /* Na mesma fila da conversa: uma gravação atrasada lê o descritor ausente
     e desiste, ou termina antes de a remoção apagar o que ela gravou. A
     conversa removida esquece o `ses_` pendente em memória. */
  return await naFilaDaConversa(nome, async () => {
    const resultado = await invoke('casca_conversa_remover', {nome});
    esquecerSessaoPendenteDaConversa(nome);
    return resultado;
  });
}
