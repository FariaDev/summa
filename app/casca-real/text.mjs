// @ts-check
import attachments from './src/generated/attachments.core.js';
import {PDF_HEADERS} from './src/chat/chat-pdf.mjs';
import {withoutTutorPrompt} from './src/agents/tutor-prompt-text.mjs';
import {t as uiT} from './src/ui-text.mjs';
import {isImageOnlyPrompt} from './src/image-only-send.mjs';

/* Conteúdo da mensagem (texto + imagens): núcleo Bend (core/attachments.bend).
   O displayUserText da Mesa continua local — os marcadores de contexto/
   referências/conferência são específicos daqui. */
const Nil = {$: 'Nil'};
const toList = (xs) => xs.reduceRight((tail, head) => ({$: 'Con', head, tail}), Nil);
const fromList = (node) => {
  const out = [];
  for (let current = node; current && current.$ === 'Con'; current = current.tail) out.push(current.head);
  return out;
};
const coerce = (value) => (typeof value === 'string' ? value : '');

/* Blocos que o main apensa à mensagem e que o transcript não mostra. O bloco
   atual (`[Contexto da Mesa]`, core/studycontext.bend) vai até o fim; os
   marcadores antigos ficam para as conversas já gravadas. O bilhete da Conversa
   (`[Da Conversa]`) saiu na #50, mas sessões gravadas antes dele ainda o trazem
   DEPOIS do contexto da Mesa, até o fim do texto — o padrão fica separado
   porque com `studyContext: false` não havia bloco da Mesa nenhum antes dele. */
function escapeRegExp(text){return text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
/* O bloco de PDF anexado vai até o fim, como o contexto. Sem o contexto da
   mesa (estudo desligado) ele ficaria visível com o caminho do arquivo. */
const PDF_BLOCK=new RegExp(`\\n\\n\\[(?:${PDF_HEADERS.map(escapeRegExp).join('|')})\\][\\s\\S]*$`);
const CONTEXT_BLOCKS=[
 /* Menção `@` (#53): cabeçalho e a linha de instruções; só esse trecho sai, o contexto vem depois. */
 /\n\n\[Ferramenta pedida na Mesa:[^\]\n]*\][^\n]*\n[^\n]*/,
 /* "Perguntar aqui" do Quadro (#227): cabeçalho da peça e uma linha por fato. */
 /\n\n\[Peça na Mesa:[^\]\n]*\](?:\n[^\n]+)*/,
 /\n\n\[Da Conversa\][\s\S]*$/,
 /\n\n\[(?:Contexto da Mesa|Desk context)\][\s\S]*$/,
 PDF_BLOCK,
 /* Cadernos anexados (a página do Ambitus no modo mini, `notebook-note.cjs`): o caminho do arquivo não aparece na bolha. */
 /(?:^|\n\n)\[(?:Cadernos anexados à mensagem|Notebooks attached to the message)\][\s\S]*$/,
 /\n\n\[Contexto da sessão na Mesa:[\s\S]*?(?=\n\n\[Referências abertas|$)/,
 /\n\n\[Referências abertas[\s\S]*$/,
 /\n\n\[Conferência visual[\s\S]*$/,
];

export function displayUserText(text){
 if(typeof text!=='string')return '';
 /* O prompt do tutor às vezes volta como fala (OpenCode colava no envio; Pi e
    Claude usam canal de sistema, mas a bolha é a mesma). */
 let t=withoutTutorPrompt(text);
 if(!t)return '';
 /* Todos os blocos de contexto/cartão/imagem começam por `[`: sem `[` no texto,
    pula o conjunto inteiro de 11 regexes. */
 if(t.includes('[')){
  /* O resultado do cartão é um prompt da Mesa, não fala do aluno: depois do
     reload a bolha não pode repetir o marcador nem o conteúdo do cartão. */
  const result=t.match(/^\[Resultado do cartão: [^\]]+\]\n([\s\S]*)$/);
  if(result)return /^(?:Quiz|Pergunta):/m.test(result[1])?uiT('quiz.sentQuiz'):uiT('quiz.sentAsk');
  for(const block of CONTEXT_BLOCKS)t=t.replace(block,'');
  /* Só imagem (#109): o pedido leva a frase padrão marcada; a bolha fica só com a imagem. */
  if(isImageOnlyPrompt(t))return '';
 }
 if((t.includes('/conferir')&&/^\/conferir\b/.test(t.trim()))||text.includes('Conferência visual solicitada pelo usuário')){
  const extra=t.replace(/^\/conferir\s*/,'').replace(/^Confira minha resolução e indique o primeiro erro relevante\.?\s*/i,'').trim();
  const label=uiT('conferir.sessionLabel');
  return extra&&extra!=='Confira minha resolução.'?`${label}\n${extra}`:label;
 }
 return t;
}

export function contentParts(m){
 const content=m?.content;
 const isString=typeof content==='string';
 const out=attachments.contentParts(isString,isString?content:'',toList((Array.isArray(content)?content:[]).map(c=>({
  $:'ContentPart',
  kind:coerce(c?.type),
  text:coerce(c?.text),
  data:coerce(c?.data),
  url:coerce(c?.url),
  mimeType:coerce(c?.mimeType)
 }))));
 return {text:attachments.contentText(out),images:fromList(attachments.contentImages(out))};
}

/* `source` das imagens, na MESMA ordem de `contentParts().images`: o rótulo
   acessível da página marcada pelo tutor (#113) mora ali. A regra de quais
   partes viram imagem é a do núcleo (`url` ou `data`, tipo `image`). */
export function imageSources(m){
 const content=m?.content;
 if(!Array.isArray(content))return [];
 const out=[];
 for(const part of content){
  if(!part||part.type!=='image')continue;
  if(!part.url&&!part.data)continue;
  out.push(typeof part.source==='string'?part.source:'');
 }
 return out;
}
