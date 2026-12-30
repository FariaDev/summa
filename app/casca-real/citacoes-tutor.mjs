// @ts-check
/* As citações do tutor conferidas contra os arquivos. Página que não existe fica
   sem link, e o tutor sabe disso na mensagem seguinte; página que existe mas que
   ele não abriu nesta conversa ganha um aviso só. O que ele leu sai do próprio
   histórico, então vale também para a conversa reaberta. O aluno não vê nada
   disto: os avisos vão no `[Contexto da Mesa]`, que a tela não mostra. */

const TEXTOS_CITACAO = {
  'pt-BR': {
    semPagina: '- citação sem link na sua última resposta: {name} tem {total} páginas; a p. {page} não existe',
    naoAberta: '- páginas que você citou sem abrir nesta conversa (confira antes de citar de novo): {lista}',
  },
  en: {
    semPagina: '- citation without a link in your last reply: {name} has {total} pages; p. {page} does not exist',
    naoAberta: '- pages you cited without opening them in this conversation (check before citing them again): {lista}',
  },
};
const MAX_CITACOES_AVISADAS = 5;
const ESPERA_DA_CONTA_MS = 1500;

/** @param {unknown} caminho */
const nomeDoPdfCitado = (caminho) => String(caminho || '').split(/[\\/]/).pop() || '';
/** @param {any} mensagem */
const partesDaMensagem = (mensagem) => (Array.isArray(mensagem?.content) ? mensagem.content : []);
/** @param {any} mensagem */
const falaDaMensagem = (mensagem) => (typeof mensagem?.content === 'string' ? mensagem.content
  : partesDaMensagem(mensagem).filter((/** @type {any} */ p) => p?.type === 'text').map((/** @type {any} */ p) => String(p.text || '')).join('\n\n'));

/** As páginas que uma chamada de `ler_pdf` entregou, pelo cabeçalho de cada uma. @param {any} parte @returns {string[]} `nome|página` */
function paginasEntregues(parte) {
  if (parte?.type !== 'toolCall' || parte.isError === true || !/ler_pdf$/.test(String(parte.name || ''))) return [];
  const nome = nomeDoPdfCitado(parte.arguments?.caminho).normalize('NFC');
  /* O texto do PDF pode ter uma linha igual ao cabeçalho: só vale a página que foi pedida. */
  const de = Number(parte.arguments?.pagina), ate = Number(parte.arguments?.ate) || de;
  return [...String(parte.result || '').matchAll(/^--- p\. (\d+)/gm)].map(([, pagina]) => pagina)
    .filter((pagina) => !(de >= 1) || (Number(pagina) >= de && Number(pagina) <= ate)).map((pagina) => `${nome}|${pagina}`);
}

/**
 * @param {{
 *   achar: (texto: string, nomes: string[]) => Array<{name: string, page: number}>,
 *   biblioteca: (conversa: string) => Promise<Array<{name: string, path: string}>>,
 *   contar: (caminho: string) => Promise<number>,
 *   publicar: (fato: {path: string, total: number}) => void}} deps
 *   `achar`: o `findRefs` da conversa (`ref-find.mjs`); `biblioteca`: os PDFs da matéria da conversa; `publicar`: conta à tela quantas páginas o arquivo tem.
 */
export function criarCitacoesTutor({achar, biblioteca, contar, publicar}) {
  /** @type {Map<string, number>} */
  const totais = new Map();

  /** @param {string} path @param {unknown} total */
  function anotarTotal(path, total) {
    const paginas = Number(total);
    if (!path || !Number.isInteger(paginas) || paginas < 1 || totais.get(path) === paginas) return;
    totais.set(path, paginas);
    publicar({path, total: paginas});
  }

  /** @param {string} conversa @param {string} texto */
  async function citadas(conversa, texto) {
    if (!/\.pdf/i.test(texto)) return [];
    const pdfs = await biblioteca(conversa);
    /* Nome repetido na matéria: o link também abre o primeiro. */
    return achar(texto, pdfs.map(({name}) => name)).map(({name, page}) => ({name, page, path: pdfs.find((um) => um.name === name)?.path || ''}));
  }

  /** @param {Array<{path: string, page: number}>} lista */
  async function contarCitadas(lista) {
    /** @type {Map<string, number>} */
    const maiores = new Map();
    for (const {path, page} of lista) maiores.set(path, Math.max(page, maiores.get(path) || 1));
    for (const [path, page] of maiores) {
      if (page > (totais.get(path) || 1)) anotarTotal(path, await contar(path).catch(() => 0));
    }
  }

  return {
    anotarTotal,

    /**
     * Confere a resposta que acabou. Só abre o arquivo quando a página citada
     * passa do que já se sabe dele; a página 1 todo PDF tem.
     * @param {string} conversa @param {any} mensagem @returns {Promise<void>}
     */
    async conferir(conversa, mensagem) {
      await contarCitadas(await citadas(conversa, falaDaMensagem(mensagem)));
    },

    /**
     * As linhas para o tutor sobre a última resposta dele.
     * @param {string} conversa @param {unknown} mensagens as do descritor, na ordem @param {string} [idioma]
     * @returns {Promise<string[]>}
     */
    async avisos(conversa, mensagens, idioma = 'pt-BR') {
      const lista = Array.isArray(mensagens) ? mensagens : [];
      const resposta = lista.slice(lista.findLastIndex((m) => m?.role === 'user') + 1).filter((m) => m?.role === 'assistant');
      const unicas = new Map((await citadas(conversa, resposta.map(falaDaMensagem).join('\n\n'))).map((uma) => [`${uma.name.normalize('NFC')}|${uma.page}`, uma]));
      if (!unicas.size) return [];
      /* Conversa reaberta: ninguém contou ainda. O envio não espera um PDF lento;
         sem a conta, a página vale como existente. */
      let relogio;
      const pressa = new Promise((resolver) => { relogio = setTimeout(resolver, ESPERA_DA_CONTA_MS); });
      await Promise.race([contarCitadas([...unicas.values()]), pressa]);
      clearTimeout(relogio);
      const textos = TEXTOS_CITACAO[idioma === 'en' ? 'en' : 'pt-BR'];
      const preencher = (/** @type {string} */ texto, /** @type {Record<string, unknown>} */ valores) => texto.replace(/\{(\w+)\}/g, (_, nome) => String(valores[nome]));
      /* O que o aluno citou ele tem na mão; e o aviso já dado, por estar numa
         mensagem de aluno, entra aqui e não se repete. */
      const conhecidas = new Set([
        ...lista.flatMap((m) => partesDaMensagem(m).flatMap(paginasEntregues)),
        ...(await citadas(conversa, lista.filter((m) => m?.role === 'user').map(falaDaMensagem).join('\n\n'))).map(({name, page}) => `${name.normalize('NFC')}|${page}`),
      ]);
      const existe = (/** @type {{path: string, page: number}} */ {path, page}) => page <= (totais.get(path) ?? Infinity);
      const semPagina = [...unicas.values()].filter((uma) => !existe(uma)).slice(0, MAX_CITACOES_AVISADAS);
      const naoAbertas = [...unicas].filter(([chave, uma]) => existe(uma) && !conhecidas.has(chave)).map(([, uma]) => uma).slice(0, MAX_CITACOES_AVISADAS);
      return [
        ...semPagina.map(({name, page, path}) => preencher(textos.semPagina, {name, page, total: totais.get(path)})),
        ...(naoAbertas.length ? [preencher(textos.naoAberta, {lista: naoAbertas.map(({name, page}) => `${name}, p. ${page}`).join('; ')})] : []),
      ];
    },
  };
}
