// @ts-check
import {t,text} from '../ui-text.mjs';

/* A falha de geração da pergunta (#519) tem o mesmo formato no quiz da seção
   e na prova do capítulo: `{tipo:'curto'|'formato'|'motor'|'arquivo',detalhe}`.
   O texto do motor é um só; cada tela decide a frase de seção/capítulo e a de
   "tente de novo". O formato inválido do modelo (#534) tem frase curta própria
   e o detalhe técnico fica só no desk.log. Só motor/rede/tempo esgotado mudam
   ao repetir; "pouco texto" e o formato recusado não (#581). */

const PERMANENTES=new Set(['curto','formato','grande','multiSelect','arquivo']);

/**
 * Traduz a falha devolvida pelo host para o texto que aparece no painel.
 * @param {{tipo?: string, detalhe?: string}|null|undefined} falha
 * @param {{curto: string, falhou: string}} chaves chaves de catálogo da tela
 * @returns {string}
 * @example textoDaFalha({tipo: 'motor', detalhe: 'fetch failed'}, {curto: 'livros.quiz.curto', falhou: 'livros.quiz.falhou'})
 * // 'O motor não respondeu: fetch failed'
 */
export function textoDaFalha(falha,chaves){
 if(falha?.tipo==='formato')return t('livros.geracao.formato');
 if(falha?.tipo==='grande')return t('livros.geracao.grande');
 if(falha?.tipo==='multiSelect')return t('livros.geracao.multiSelect');
 if(falha?.tipo==='curto')return t(chaves.curto);
 if(falha?.tipo==='arquivo')return t('livros.geracao.arquivo');
 /* O erro pode vir marcado do catálogo (`message(...)`): `text` traduz sem
    trocar a frase do motor; texto simples (ex.: "fetch failed") passa igual. */
 if(falha?.detalhe){
  const motivo=text(falha.detalhe);
  /* Frases do chat que não se aplicam à geração do livro: a de rede fala em
     "sua mensagem", a de timeout em preencher campos, a de tamanho em
     sugestão. O livro tem frase própria para cada uma (#519). */
  const propria={
   [t('opencode.event.network')]:'livros.geracao.semConexao',
   [t('review.error.timeout')]:'livros.geracao.timeout',
   [t('review.error.tooBig')]:'livros.geracao.grande',
   [t('review.error.notStarted')]:'livros.geracao.naoIniciou',
  }[motivo];
  if(propria)return t(propria);
  return t('livros.geracao.motor',{motivo});
 }
 return t(chaves.falhou);
}

/**
 * Diz se repetir a geração pode mudar o resultado. "Pouco texto", formato,
 * tamanho e estado do arquivo não mudam ao repetir; motor, rede e tempo
 * esgotado mudam. A tela só oferece "Tentar de novo" quando isto é verdade.
 * @param {{tipo?: string}|null|undefined} falha
 * @returns {boolean}
 * @example podeTentarDeNovo({tipo: 'motor'}) // true
 * @example podeTentarDeNovo({tipo: 'curto'}) // false
 */
export function podeTentarDeNovo(falha){
 const tipo=falha?.tipo;
 return !tipo||!PERMANENTES.has(tipo);
}
