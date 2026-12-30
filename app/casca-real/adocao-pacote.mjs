// @ts-check
/* Adoção de pacote importado (`desk/src/study-data/adopt-package.cjs` inteiro
   + `desk/main.cjs:280-285` da 1.5.3): module próprio, fora do shim de boot.
   Mescla por matéria `review.json`, `bookmarks.json`, `resume.json` e
   `pdf-notes.json` do pacote; apaga `resume.xopp` fora das raízes importadas;
   recusa link simbólico/JSON ilegível/inválido no store local com as mesmas
   mensagens; converte só conversas `claude`/`opencode` em transcrição e recusa
   caminho fora da pasta de conversas do pacote; grava a config POR ÚLTIMO e
   desfaz tudo (bytes de antes + conversas criadas apagadas) se algo falhar.
   Escrita e rollback ficam no host Rust (`src-tauri/src/adocao.rs`), que
   resolve os caminhos a partir de `dir_casca` e da lista fechada de lojas;
   nenhum caminho de escrita vem da webview. */

import {mensagemBackup} from './backup-textos.mjs';
import {describeReceived as descreverRecebidoFiel} from './src/error-detail.mjs';
import {externalizarMensagensDaConversa} from './anexos-conversa.mjs';
import {aplicarPatchConversa, criarConversaNativa} from './loja-conversa.mjs';
import {normalizarMensagensLegadas} from './leitor-mensagens.mjs';

const ADOCAO_LOJAS_ORDEM = ['review.json', 'bookmarks.json', 'resume.json', 'pdf-notes.json'];

/** @param {unknown} valor @returns {boolean} */
function adocaoPacoteEhPlano(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** @param {string} idioma @param {string} chave @param {Record<string, unknown>} [args] @returns {string} */
function adocaoPacoteMensagem(idioma, chave, args) {
  return mensagemBackup(idioma === 'en' ? 'en' : 'pt-BR', chave, args);
}

/**
 * O `readLocal` fiel (`adopt-package.cjs:22-31`): `lstat` sem seguir link,
 * ausente/não-arquivo vale `{}`, JSON ilegível/inválido e objeto ausente
 * sobem com as mensagens fiéis.
 * @param {any} host @param {string} nome @param {string} idioma
 * @returns {Promise<Record<string, any>>}
 */
async function adocaoPacoteLerLocal(host, nome, idioma) {
  const leitura = await host.lerLocal(nome);
  const tipo = leitura?.tipo;
  if (tipo === 'link') throw Error(adocaoPacoteMensagem(idioma, 'err.pkg.localSymlink', {name: nome}));
  if (tipo === 'ausente' || tipo === 'nao_arquivo') return {};
  if (tipo === 'ilegivel') throw Error(adocaoPacoteMensagem(idioma, 'err.pkg.localUnreadable', {name: nome}));
  let bruto;
  try {
    bruto = JSON.parse(String(leitura?.texto ?? ''));
  } catch {
    throw Error(adocaoPacoteMensagem(idioma, 'err.pkg.localUnreadable', {name: nome}));
  }
  if (!adocaoPacoteEhPlano(bruto)) {
    throw Error(adocaoPacoteMensagem(idioma, 'err.pkg.localInvalid', {name: nome, received: descreverRecebidoFiel(bruto)}));
  }
  return bruto;
}

/**
 * O `annotations.resolveAbs` fiel (`annotations.cjs:407-422`): candidatos
 * `rel` (sem `..` nem absoluto) e `name` (sem separador) sob cada raiz, com
 * existência/arquivo conferidos pelo host.
 * @param {{rel?: unknown, name?: unknown}} item @param {string[]} raizes @param {any} host
 * @returns {Promise<string>}
 */
async function adocaoPacoteResolverAbs(item, raizes, host) {
  const candidatos = [];
  const rel = typeof item?.rel === 'string' ? item.rel.replace(/\\/g, '/') : '';
  const nome = typeof item?.name === 'string' ? item.name : '';
  const relAbsoluto = rel ? await host.ehAbsoluto(rel) : false;
  for (const raiz of Array.isArray(raizes) ? raizes : []) {
    if (typeof raiz !== 'string' || !raiz) continue;
    if (rel && !rel.split('/').includes('..') && !relAbsoluto) candidatos.push(await host.resolverCaminho(raiz, rel));
    if (nome && !nome.includes('/') && !nome.includes('\\') && nome !== '..') candidatos.push(await host.resolverCaminho(raiz, nome));
  }
  for (const candidato of candidatos) {
    try {
      if ((await host.estatistica(candidato))?.ehArquivo === true) return candidato;
    } catch { /* segue para o próximo */ }
  }
  return '';
}

/**
 * O `resolveNoteStore`/`importNoteStore` fiel (`package-source.cjs:42-95`):
 * reancora as anotações nas raízes do destino; `ref.path` que já aponta para
 * um arquivo existente ou sob as raízes fica como está; item sem material
 * mantém trecho/observação com caminho vazio.
 * @param {unknown} raw @param {string[]} raizes @param {any} host
 * @returns {Promise<Record<string, any>[]>}
 */
async function adocaoPacoteResolverNotaStore(raw, raizes, host) {
  const raizesResolvidas = [];
  for (const raiz of Array.isArray(raizes) ? raizes : []) {
    if (typeof raiz === 'string' && raiz) raizesResolvidas.push(await host.resolverCaminho(raiz, ''));
  }
  const lista = Array.isArray(raw)
    ? raw
    : adocaoPacoteEhPlano(raw) && Array.isArray(raw.items) ? raw.items : [];
  const saida = [];
  for (const item of lista) {
    if (!adocaoPacoteEhPlano(item)) continue;
    const ref = adocaoPacoteEhPlano(item.ref) ? item.ref : item;
    const quote = typeof item.quote === 'string' ? item.quote : '';
    const note = typeof item.note === 'string' ? item.note : '';
    if (!quote.trim() && !note.trim()) continue;
    const rel = typeof ref.rel === 'string' ? ref.rel : '';
    const nome = typeof ref.name === 'string' ? ref.name : '';
    let resolvido = '';
    const candidato = typeof ref.path === 'string' ? ref.path : '';
    if (candidato) {
      try {
        if ((await host.estatistica(candidato))?.ehArquivo === true) resolvido = candidato;
      } catch { /* tenta rel/name abaixo */ }
    }
    if (!resolvido) resolvido = await adocaoPacoteResolverAbs({rel, name: nome}, raizesResolvidas, host);
    if (!resolvido && candidato && await host.dentroRaizes(candidato, raizesResolvidas)) resolvido = candidato;
    const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Math.trunc(Number(item.updatedAt)) : 0;
    const createdAt = Number.isFinite(Number(item.createdAt)) ? Math.trunc(Number(item.createdAt)) : updatedAt;
    saida.push({
      id: typeof item.id === 'string' && item.id ? item.id : `n-${globalThis.crypto.randomUUID()}`,
      kind: item.kind === 'duvida' ? 'duvida' : 'nota',
      quote,
      note,
      ref: {
        name: nome,
        rel,
        path: resolvido,
        page: Number.isFinite(Number(ref.page)) ? Math.max(0, Math.trunc(Number(ref.page))) : 0,
      },
      createdAt: createdAt || Date.now(),
      updatedAt: updatedAt || createdAt || Date.now(),
    });
  }
  return saida;
}

/**
 * O `adoptPackage` fiel (`adopt-package.cjs:18-72`) com a ordem preservada:
 * lojas (`review`, `bookmarks`, `resume`, `pdf-notes`) → conversas → config.
 * Falha em qualquer passo chama `host.desfazer()` (bytes de antes restaurados
 * e conversas criadas apagadas) e relança; sucesso confirma a transação.
 * @param {{resultado: any, cursoId?: string, host: any, idioma?: string, escreverConfiguracao?: () => Promise<void> | void}} opcoes
 * @returns {Promise<{sessions: Array<{path: string, started: number, preview: any}>}>}
 */
export async function adotarPacote({resultado, cursoId, host, idioma = 'pt-BR', escreverConfiguracao = async () => {}}) {
  const curso = String(resultado?.courseId ?? cursoId ?? '');
  const importId = typeof resultado?.importId === 'string' ? resultado.importId : '';
  const raizes = [resultado?.materialsDir, resultado?.learningDir].filter((raiz) => typeof raiz === 'string' && raiz);
  /** @type {Array<{path: string, started: number, preview: any}>} */
  const sessoes = [];
  await host.iniciar();
  try {
    for (const nome of ADOCAO_LOJAS_ORDEM) {
      const pacote = await host.lerLojaPacote(importId, nome);
      if (!pacote?.existe) continue;
      const antigo = await adocaoPacoteLerLocal(host, nome, idioma);
      const incoming = JSON.parse(String(pacote.texto ?? ''));
      /* Anotações: porta o payload (novo portátil ou v1) para caminhos DENTRO
         do destino da matéria importada. Nunca copia o caminho da origem. */
      let slice = nome === 'pdf-notes.json'
        ? await adocaoPacoteResolverNotaStore(incoming, raizes, host)
        : (adocaoPacoteEhPlano(incoming) && Object.hasOwn(incoming, curso) ? incoming[curso] : incoming);
      /* O pacote não pode transformar o caderno do autor em autorização local. */
      if (nome === 'resume.json' && adocaoPacoteEhPlano(slice) && typeof slice.xopp === 'string'
        && !(await host.dentroRaizes(slice.xopp, raizes))) {
        slice = {...slice, xopp: ''};
      }
      await host.gravarLoja(nome, `${JSON.stringify({...antigo, [curso]: slice})}\n`);
    }
    for (const entrada of (Array.isArray(resultado?.record?.conversations) ? resultado.record.conversations : [])) {
      const arquivo = typeof entrada?.file === 'string' ? entrada.file : String(entrada?.file ?? '');
      /* Só transcrição (#79): sessão do Pi já chegou como transcrição Claude;
         nenhum JSONL do autor vira sessão viva aqui. */
      if (entrada?.engine !== 'claude' && entrada?.engine !== 'opencode') continue;
      if ((await host.conversaDentro(importId, arquivo)) !== true) {
        throw Error(adocaoPacoteMensagem(idioma, 'err.pkg.sessionOutside', {received: descreverRecebidoFiel(entrada?.file)}));
      }
      const registro = JSON.parse(await host.lerConversaPacote(importId, arquivo));
      const base = criarConversaNativa({engine: entrada.engine, courseId: curso});
      const nomeConversa = `${base.engine}-${base.id}.json`;
      /* `createNativeConversation` publica o descritor vazio primeiro, como a
         1.5.3; o host registra a conversa criada e o rollback apaga descritor
         e pasta de anexos dela se qualquer passo seguinte falhar. */
      const criada = await host.criarConversa(JSON.stringify(base));
      const normalizadas = normalizarMensagensLegadas(registro?.messages || []);
      /* `updateNativeConversation` → `attachments.storeMessages`
         (`conversations.cjs:366`, `conversation-attachments.cjs:68-177`):
         cada parte `type:'image'` com `data` base64 vira arquivo por conteúdo
         em `conversations/attachments/<engine>-<uuid>/<sha256>.<ext>` e a
         mensagem guarda `{type:'image', attachment, mimeType, source?, bytes}`. */
      const mensagens = await externalizarMensagensDaConversa(
        async (comando, args = {}) => {
          if (comando !== 'casca_conversa_anexo_gravar') {
            throw Error(`adocao-pacote: comando de anexo inesperado: ${comando}`);
          }
          return host.gravarAnexo(String(args.nome ?? ''), String(args.anexo ?? ''), String(args.base64 ?? ''));
        },
        nomeConversa,
        normalizadas,
      );
      const descritor = aplicarPatchConversa(base, {
        messages: mensagens,
        preview: String(registro?.preview || 'Sessão importada').slice(0, 160),
      });
      await host.gravarConversa(nomeConversa, JSON.stringify(descritor));
      sessoes.push({
        path: criada?.caminho,
        started: Date.now(),
        preview: registro?.preview || 'Sessão importada',
      });
    }
    await escreverConfiguracao();
  } catch (erro) {
    try { await host.desfazer(); } catch { /* rollback é engolido item a item no host, como na 1.5.3 */ }
    throw erro;
  }
  try { await host.confirmar(); } catch { /* só limpa os backups em memória do host */ }
  return {sessions: sessoes};
}

/**
 * Adaptador do host Rust (`casca_adocao_*` + `casca_stat_simples`) usado pelo
 * shim; os caminhos de escrita não trafegam por aqui (só o nome fechado da
 * loja e o JSON do descritor).
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 */
export function hostAdocaoTauri(invoke) {
  return {
    iniciar: async () => { await invoke('casca_adocao_iniciar', {}); },
    lerLocal: (/** @type {string} */ nome) => invoke('casca_adocao_ler_local', {nome}),
    gravarLoja: async (/** @type {string} */ nome, /** @type {string} */ texto) => {
      await invoke('casca_adocao_gravar_loja', {nome, texto});
    },
    lerLojaPacote: (/** @type {string} */ importId, /** @type {string} */ nome) =>
      invoke('casca_adocao_ler_loja_pacote', {importId, nome}),
    conversaDentro: (/** @type {string} */ importId, /** @type {string} */ arquivo) =>
      invoke('casca_adocao_conversa_dentro', {importId, arquivo}),
    lerConversaPacote: (/** @type {string} */ importId, /** @type {string} */ arquivo) =>
      invoke('casca_adocao_ler_conversa_pacote', {importId, arquivo}),
    criarConversa: (/** @type {string} */ texto) => invoke('casca_adocao_criar_conversa', {texto}),
    gravarAnexo: (/** @type {string} */ nome, /** @type {string} */ anexo, /** @type {string} */ base64) =>
      invoke('casca_conversa_anexo_gravar', {nome, anexo, base64}),
    gravarConversa: (/** @type {string} */ nome, /** @type {string} */ texto) =>
      invoke('casca_conversa_gravar', {nome, texto}),
    confirmar: async () => { await invoke('casca_adocao_confirmar', {}); },
    desfazer: async () => { await invoke('casca_adocao_desfazer', {}); },
    resolverCaminho: (/** @type {string} */ base, /** @type {string} */ caminho) =>
      invoke('casca_adocao_resolver_caminho', {base: String(base ?? ''), caminho: String(caminho ?? '')}),
    ehAbsoluto: async (/** @type {string} */ caminho) =>
      (await invoke('casca_adocao_eh_absoluto', {caminho: String(caminho ?? '')})) === true,
    dentroRaizes: async (/** @type {string} */ caminho, /** @type {string[]} */ raizes) =>
      (await invoke('casca_adocao_dentro_raizes', {
        caminho: String(caminho ?? ''),
        raizes: Array.isArray(raizes) ? raizes.map(String) : [],
      })) === true,
    estatistica: (/** @type {string} */ caminho) =>
      invoke('casca_stat_simples', {caminho: String(caminho ?? '')}).catch(() => null),
  };
}
