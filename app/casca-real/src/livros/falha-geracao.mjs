// @ts-check
import {parseMessage} from '../i18n.mjs';
import {t,text} from '../ui-text.mjs';

/* A falha de geração da pergunta (#519) tem o mesmo formato no quiz da seção
   e na prova do capítulo: `{tipo:'curto'|'formato'|'motor'|'arquivo',detalhe}`.
   O texto do motor é um só; cada tela decide a frase de seção/capítulo e a de
   "tente de novo". O formato inválido do modelo (#534) tem frase curta própria
   e o detalhe técnico fica só no desk.log. Só "pouco texto" é permanente:
   formato, tamanho, multiSelect e arquivo podem mudar ao repetir (#581). */

const PERMANENTES=new Set(['curto']);

/**
 * Traduz a falha devolvida pelo host para o texto que aparece no painel.
 * @param {{tipo?: string, detalhe?: string}|null|undefined} falha
 * @param {{curto: string, falhou: string}} chaves chaves de catálogo da tela
 * @returns {string}
 * @example textoDaFalha({tipo: 'motor', detalhe: 'fetch failed'}, {curto: 'livros.quiz.curto', falhou: 'livros.quiz.falhou'})
 * // 'Não deu para preparar a pergunta agora.'
 */
export function textoDaFalha(falha,chaves){
 if(falha?.tipo==='formato')return t('livros.geracao.formato');
 if(falha?.tipo==='grande')return t('livros.geracao.grande');
 if(falha?.tipo==='multiSelect')return t('livros.geracao.multiSelect');
 if(falha?.tipo==='curto')return t(chaves.curto);
 if(falha?.tipo==='arquivo')return t('livros.geracao.arquivo');
 /* Só frase do catálogo chega à pessoa: as próprias do livro abaixo ou uma
    marcada (`message(...)`). Texto simples é técnico e já está no desk.log. */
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
  if(parseMessage(falha.detalhe)&&motivo!==t('err.opencode.unreachable'))return motivo;
 }
 return t(chaves.falhou);
}

/**
 * Diz se repetir a geração pode mudar o resultado. "Pouco texto" não muda;
 * motor, rede, tempo esgotado, formato, tamanho, multiSelect e arquivo
 * podem mudar. A tela só oferece "Tentar de novo" quando isto é verdade.
 * @param {{tipo?: string}|null|undefined} falha
 * @returns {boolean}
 * @example podeTentarDeNovo({tipo: 'motor'}) // true
 * @example podeTentarDeNovo({tipo: 'curto'}) // false
 */
export function podeTentarDeNovo(falha){
 const tipo=falha?.tipo;
 return !tipo||!PERMANENTES.has(tipo);
}
