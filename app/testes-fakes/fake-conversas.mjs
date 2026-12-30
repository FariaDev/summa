// @ts-check
/* Fake em memória de `conversations/` (comandos `casca_conversa_*` do Rust):
   a loja dos descritores nativos `(opencode|claude)-<uuid>.json` da fiel 1.5.3. */
import {criarConversaNativa} from '../casca-real/loja-conversa.mjs';

export class ConversasNativasFake {
  /** @param {string} dirCasca pasta isolada que o `casca_config` devolve em `dir` */
  constructor(dirCasca) {
    this.dirCasca = dirCasca;
    /** @type {Map<string, string>} nome do arquivo → texto gravado */
    this.arquivos = new Map();
  }

  /** Planta um descritor válido e devolve o caminho dele.
   * @param {Parameters<typeof criarConversaNativa>[0]} opcoes @returns {string} */
  plantar(opcoes) {
    const descritor = criarConversaNativa(opcoes);
    const nome = `${descritor.engine}-${descritor.id}.json`;
    this.arquivos.set(nome, JSON.stringify(descritor));
    return this.caminho(nome);
  }

  /** @param {string} nome @returns {string} */
  caminho(nome) { return `${this.dirCasca}/conversations/${nome}`; }

  /** @param {string} caminho @returns {Record<string, any> | null} */
  ler(caminho) {
    const texto = this.arquivos.get(String(caminho).split('/').pop() || '');
    return texto === undefined ? null : JSON.parse(texto);
  }

  /** @param {string} comando @returns {boolean} */
  atende(comando) { return comando.startsWith('casca_conversa_'); }

  /** @param {string} comando @param {Record<string, any>} args @returns {string | boolean | null} */
  invoke(comando, args) {
    const nome = String(args.nome || '');
    if (comando === 'casca_conversa_ler') return this.arquivos.get(nome) ?? null;
    if (comando === 'casca_conversa_gravar') { this.arquivos.set(nome, String(args.texto)); return this.caminho(nome); }
    if (comando === 'casca_conversa_turno_remover') return this.arquivos.delete(`${nome}.turn`);
    throw Error(`fake de conversas: recebido comando ${JSON.stringify(comando)}; esperado casca_conversa_ler, casca_conversa_gravar ou casca_conversa_turno_remover.`);
  }
}
