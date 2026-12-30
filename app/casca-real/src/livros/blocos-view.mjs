// @ts-check
import {platformKeyText} from '../platform-key-text.mjs';
import {t} from '../ui-text.mjs';
import {ajustarBlocos,linhaDoCorte} from './blocos-ajustes.mjs';

const cores={texto:1,titulo:5,codigo:3,nota:1,figura:2,exercicio:5};

function elemento(tag,classe,texto=''){
 const el=document.createElement(tag);
 el.className=classe;
 el.textContent=texto;
 return el;
}

/**
 * Monta a faixa e as caixas; Pronto publica as operações não desfeitas.
 * @param {object} opcoes
 * @param {number} opcoes.pagina
 * @param {import('./blocos-ajustes.mjs').Bloco[]} opcoes.base
 * @param {ReturnType<typeof import('./leitura-pagina.mjs').montarPagina>} opcoes.folha
 * @param {(ops:import('./blocos-ajustes.mjs').Operacao[])=>Promise<void>} opcoes.salvar
 * @example const inspetor=montarInspetor({pagina,base,folha,salvar});
 */
export function montarInspetor({pagina,base,folha,salvar}){
 const faixa=elemento('div','livros-blocos-faixa'),acoes=elemento('div','livros-blocos-acoes');
 const titulo=elemento('strong','',t('livros.blocos.titulo')),selecao=elemento('span','livros-blocos-selecao');
 const juntar=elemento('button','livros-blocos-primario',t('livros.blocos.juntar')),separar=elemento('button','',t('livros.blocos.separar'));
 const tirar=elemento('button','',t('livros.blocos.tirar')),desfazer=elemento('button','',t('livros.blocos.desfazer'));
 const pronto=elemento('button','livros-blocos-primario',t('livros.blocos.pronto')),erro=elemento('span','livros-blocos-erro',t('livros.blocos.erro'));
 const caixas=elemento('div','livros-blocos-caixas');
 const escolhidos=new Set(),historico=[];
 let blocos=base,linha,ocupado=false;
 erro.setAttribute('role','alert');erro.hidden=true;
 acoes.append(selecao,juntar,separar,tirar);
 faixa.append(titulo,acoes,desfazer,pronto,erro);
 folha.folha.append(caixas);

 function atualizar(){
  const n=escolhidos.size;
  selecao.textContent=n>1?t('livros.blocos.varios',{count:n}):n?t('livros.blocos.um'):platformKeyText(t('livros.blocos.ajuda'));
  juntar.hidden=n<2;juntar.disabled=new Set([...escolhidos].map(i=>blocos[i].passo)).size<2;
  separar.hidden=n!==1;separar.disabled=linha===undefined;
  tirar.hidden=n===0;desfazer.disabled=!historico.length;
  faixa.inert=caixas.inert=ocupado;
  for(const [i,caixa] of [...caixas.children].entries())caixa.setAttribute('aria-pressed',String(escolhidos.has(i)));
 }
 function selecionar(e,i){
  const tinha=escolhidos.has(i);
  if(!e.shiftKey)escolhidos.clear();
  if(e.shiftKey&&tinha)escolhidos.delete(i);else escolhidos.add(i);
  linha=escolhidos.size===1&&escolhidos.has(i)&&e.detail?linhaDoCorte(blocos[i],folha.alturaPdf(e.clientY)):undefined;
  atualizar();
 }
 function pintar(){
  caixas.replaceChildren(...blocos.map((bloco,i)=>{
   const caixa=elemento('button','livros-bloco-caixa'),passo=elemento('span','');
   caixa.setAttribute('aria-label',t('livros.blocos.caixa',{n:i+1,passo:bloco.passo}));
   caixa.style.setProperty('--bloco-cor','var(--plot-'+(cores[bloco.tipo]??1)+')');
   caixa.dataset.passo=String(bloco.passo);caixa.dataset.tipo=bloco.tipo;
   passo.textContent=String(bloco.passo);caixa.append(passo);
   folha.posicionar(caixa,bloco.caixa);caixa.onclick=e=>selecionar(e,i);
   return caixa;
  }));
  atualizar();
 }
 /** @param {import('./blocos-ajustes.mjs').Operacao['tipo']} tipo */
 function alterar(tipo){
  const alvos=[...escolhidos].map(i=>{const {caixa,tipo}=blocos[i];return {caixa,tipo};});
  const op={tipo,pagina,alvos,...(tipo==='separar'?{linha}:{})};
  const novos=ajustarBlocos(blocos,op);
  if(novos===blocos)return;
  historico.push({op,antes:blocos});blocos=novos;
  escolhidos.clear();linha=undefined;pintar();pronto.focus();
 }
 juntar.onclick=()=>alterar('juntar');
 separar.onclick=()=>alterar('separar');
 tirar.onclick=()=>alterar('tirar');
 desfazer.onclick=()=>{
  const anterior=historico.pop();
  if(!anterior)return;
  blocos=anterior.antes;escolhidos.clear();linha=undefined;pintar();
  if(desfazer.disabled)pronto.focus();
 };
 pronto.onclick=async()=>{
  ocupado=true;erro.hidden=true;atualizar();
  try{await salvar(historico.map(({op})=>op));}
  catch{ocupado=false;erro.hidden=false;atualizar();pronto.focus();}
 };
 pintar();
 return {faixa,fechar:()=>{faixa.remove();caixas.remove();}};
}
