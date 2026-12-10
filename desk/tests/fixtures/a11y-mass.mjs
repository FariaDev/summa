/* Massa sintética para a auditoria de acessibilidade (#819, A12): itens
   devidos no Caderno, um livro na Estante e uma peça no Quadro, nos formatos
   reais de disco — para contraste, foco e nome acessível serem medidos ao
   vivo nessas telas, não só por leitura. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {tinyPdf,syntheticFigurePng} from '../helpers.mjs';
import {VERSAO_INDICE} from '../../src/livros/indice-versao.mjs';
import {roteiros,specRoteiro} from './quadro-roteiros.mjs';
import store from '../../activity-store.cjs';
import {pollUntil} from '../waits.mjs';

/**
 * Dois itens devidos no `review.json` da matéria (o formato que o Caderno lê
 * na abertura), para a aba mostrar a fila do dia com cartão e notas de grade.
 * @param {string} runtime pasta de dados do teste
 * @param {string} courseId id da matéria no config
 * @param {string} pdf caminho do PDF sintético da matéria
 * @returns {Array<{question: string}>} os itens semeados, na ordem do arquivo
 * @example seedDueNotebookItems(runtime,'A',pdf); // [{question:'Limite pela direita'},…]
 */
export function seedDueNotebookItems(runtime,courseId,pdf) {
 const itens=[
  {question:'Limite pela direita',attempt:'tentei 2',difficulty:'fatoração',ref:{name:'Limites',page:1,path:pdf}},
  {question:'Derivada da soma',attempt:'',difficulty:'',ref:{name:'Limites',page:2,path:pdf}}
 ];
 fs.writeFileSync(path.join(runtime,'review.json'),JSON.stringify({[courseId]:itens},null,1));
 return itens;
}

/**
 * Um livro importado na Estante: `livros/<sha256 do PDF>/` com `livro.pdf`,
 * `capa.png` e `indice.json` mínimos que o host de livros aceita no listar.
 * @param {string} runtime pasta de dados do teste
 * @param {string} [titulo] título que o cartão mostra
 * @returns {{id: string, titulo: string}} o livro semeado
 * @example seedShelfBook(runtime); // {id:'<64 hex>', titulo:'Algoritmos sintéticos'}
 */
export function seedShelfBook(runtime,titulo='Algoritmos sintéticos') {
 const pdf=tinyPdf('livro sintetico para a estante');
 const id=createHash('sha256').update(pdf).digest('hex');
 const dir=path.join(runtime,'livros',id);
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'livro.pdf'),pdf);
 fs.writeFileSync(path.join(dir,'capa.png'),syntheticFigurePng());
 const indice={
  versao:VERSAO_INDICE,titulo,paginas:2,capitulos:1,origemSumario:'titulos',
  secoes:[{nivel:1,titulo:'Capítulo 1',pagina:2}],
  blocos:[{pagina:2,passo:1,tipo:'texto',caixa:[60,100,500,140],texto:'Texto sintético do capítulo um.',exercicio:null}],
  semTexto:[],paginasRespostas:[]
 };
 fs.writeFileSync(path.join(dir,'indice.json'),JSON.stringify(indice)+'\n');
 return {id,titulo};
}

/**
 * Publica a peça-roteiro da árvore na conversa da matéria e abre "no quadro",
 * como o `quadro-abrir-ui`: a Livre ligada mostra a aba da peça selecionada.
 * @param {object} page página do app já aberto, com a resposta assentada
 * @param {string} runtime pasta de dados do teste
 * @param {string} conversationId caminho do descritor da conversa
 * @returns {Promise<{titulo: string}>} o título da aba do Quadro
 * @example const {titulo}=await openPieceOnBoard(page,runtime,conversationId);
 */
export async function openPieceOnBoard(page,runtime,conversationId) {
 const spec=specRoteiro(roteiros[1]);
 const activities=store.createActivityStore({runtime});
 const toolCallId='fixture-a11y-quadro';
 const item=await activities.publish({conversationId,spec,toolCallId,recordPiece:async()=>29});
 const addSlot=()=>page.evaluate(id=>{
  const slot=document.createElement('div');
  slot.className='activity-slot';
  slot.dataset.activityCall=id;
  slot.dataset.status='completed';
  document.getElementById('messages').append(slot);
 },toolCallId);
 await addSlot();
 const card=page.locator('#messages .activity-card').filter({hasText:spec.title});
 await card.locator('[data-act="open"]').waitFor();
 /* Como no quadro-abrir-ui: abrir o cartão inline e só então Enter no
    "Abrir no quadro" leva à Livre; a recarga do histórico pode apagar o slot
    posto à mão (#334), então o slot volta a cada tentativa. */
 for(let attempt=0;;attempt++){
  if(!await page.locator(`#messages [data-activity-call="${toolCallId}"]`).count())await addSlot();
  const pressed=await card.getByRole('button',{name:'Abrir no quadro'}).press('Enter',{timeout:3000}).then(()=>true,()=>false);
  if(!pressed){assert.ok(attempt<10,'o botão Abrir no quadro não ficou na matéria');continue;}
  try{await page.waitForSelector('#free-bar:not([hidden])',{timeout:10000});break;}
  catch{if(attempt>=2)throw new Error('Abrir no quadro não abriu a Livre');}
 }
 const tab=page.getByRole('tab',{name:spec.title});
 await pollUntil(()=>tab.getAttribute('aria-selected'),value=>value==='true',{what:'selecionar a aba da peça'});
 await page.locator('#quadro-piece').frameLocator('iframe').locator('.qr-head h1').filter({hasText:spec.title}).waitFor();
 return {titulo:spec.title,item};
}
