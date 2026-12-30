// @ts-check
import {$,S,toast} from './state.mjs';
import {icon} from '../icons.mjs';
import {applyIcons,build} from './view-host.mjs';
import {renderBookmark} from './dialogs.mjs';
import pdfnavCore from './generated/pdfnav.core.js';
import {t} from './ui-text.mjs';
import {message} from './i18n.mjs';
import {wholeNat} from './bend-nat.mjs';
import {showPdf} from './tabs.mjs';
import {offerBack,placeOf,restorePlace,takeBack} from './pdf/back-point.mjs';
import {measuredViewport} from './pdf/pdf-layout.mjs';
import {pdfMemory} from './pdf/pdf-memory.mjs';
import {openPdfNotes} from './pdf/pdf-notes-loader.mjs';

/* Navegação entre a resposta e o material (pedido 5): a citação que o "Citar"
   escreve (`Limites.pdf, p. 7`) — e qualquer citação parecida que o Pi devolva
   — vira link para a página do leitor. O núcleo `core/pdfref.bend` decide o
   nome e a página; aqui ficam a biblioteca da matéria, o DOM e a pilha de
   Voltar.

   Seguir uma citação guarda onde o leitor estava e o botão `.back` da cabeça
   dele desfaz; o ponto e as regras de quando ele some são do
   `pdf/back-point.mjs`.

   Aqui também se enchem os menus da folha: o sumário (`panel.outline()`), os
   favoritos nomeados da matéria (`runtime/bookmarks.json` pelo IPC, a lista
   inteira em `S.bookmarks`) e as anotações do PDF aberto. As linhas são do
   núcleo (`core/pdfnav.bend`); as caixas, do `pdf-page-view.mjs`. */

const navigationState=S;

function entryFor(name,path){
 const library=navigationState.library||[];
 if(path){const byPath=library.find(p=>String(p.path||'')===String(path));if(byPath)return byPath;}
 return library.find(p=>String(p.name||'')===String(name||''))||null;
}

/* Segue uma citação: a aba do arquivo, aberta ou nova. */
export function openRef(name,page,path){
 const hit=entryFor(name,path);
 if(!hit){toast(message('pdf.nav.missing',{name:name||path}));return false;}
 const target=Math.max(1,Math.trunc(Number(page)||1));
 /* A volta é ao que o leitor mostrava antes: quem vai recebê-la só se sabe
    depois, então os lugares são anotados antes. */
 const before=new Map(navigationState.panels.map(p=>[p,placeOf(p)]));
 const panel=showPdf(hit.path,{page:target});
 if(!panel){toast(message('pdf.nav.noReader'));return false;}
 offerBack(panel,before.get(panel)??null,{path:hit.path,page:target});
 return true;
}

export async function navBack(panel){
 const place=takeBack(panel);
 // Arquivo de outra matéria (a biblioteca mudou): não há mais onde voltar.
 if(!place||!entryFor('',place.path))return;
 /* O botão some: o foco volta para a folha, não para o corpo da janela. */
 panel.el.focus?.({preventScroll:true});
 if(panel.path===place.path)return restorePlace(panel,place,measuredViewport);
 /* Outro arquivo: o `load` do leitor já abre no lugar que está na memória. */
 const {page:at,zoom,scrollX,scrollY,rotation}=place;
 pdfMemory.set(place.path,{page:at,zoom,scrollX,scrollY,rotation});
 showPdf(place.path);
}

/* ---------- menus da folha ---------- */

/* Sobe do nó até o painel dono dele (o popover não tem id: cada leitor tem o
   seu). */
function panelOfNode(node){
 const el=node?.closest?.('.pdf-panel');
 return (navigationState.panels||[]).find(p=>p.el===el)||null;
}

/* As listas do host viram as listas do núcleo (`Bookmark`/`OutlineEntry`) —
   Nat é BigInt, como em todo artefato. */
function bendBooks(items){
 return (items||[]).reduceRight((tail,item)=>({$:'Con',head:{$:'Bookmark',
  name:String(item?.name||''),
  path:String(item?.path||''),
  page:wholeNat(item?.page,1)},tail}),{$:'Nil'});
}

function bendOutline(items){
 return (items||[]).reduceRight((tail,item)=>({$:'Con',head:{$:'OutlineEntry',
  title:String(item?.title||''),
  page:wholeNat(item?.page,1),
  depth:wholeNat(item?.depth)},tail}),{$:'Nil'});
}

async function outlineOf(panel){
 try{if(panel?.outline)return await panel.outline();}catch{}
 return [];
}

/** Os nós de uma seção do núcleo dentro de `box`, com título. @param {Element} box @param {unknown} node */
function putSection(box,node){
 const section=build(node,navHandlers);
 applyIcons(section,icon);
 box.append(section);
}

/** O sumário do PDF no menu da página. @param {any} panel @returns {Promise<void>} */
export async function fillPageMenu(panel){
 const box=panel.q('.pdf-outline'),path=panel.path;
 const entries=await outlineOf(panel);
 if(!box.isConnected||panel.path!==path)return;
 box.replaceChildren();
 const list=bendOutline(entries);
 putSection(box,pdfnavCore.navSection(pdfnavCore.outlineTitle(),pdfnavCore.emptyOutline(list),pdfnavCore.outlineEmpty(),pdfnavCore.outlineRows(list)));
}

const MENU_NOTES=6;
/** As marcas da matéria e as anotações deste PDF. @param {any} panel @returns {Promise<void>} */
export async function fillMarksMenu(panel){
 const box=panel.q('.pdf-marks-list'),path=panel.path;
 panel.paintMark();
 const paint=notes=>{
  box.replaceChildren();
  const books=bendBooks(navigationState.bookmarks);
  if((navigationState.bookmarks||[]).length)putSection(box,pdfnavCore.navSection(pdfnavCore.favoritesTitle(),false,'',pdfnavCore.bookmarkRows(books,String(path||''))));
  if(notes.length)box.append(notesSection(panel,notes));
 };
 paint([]);
 let notes=[];
 try{notes=(await window.desk.studyNotesRead({}))?.items||[];}catch{/* o diálogo de Anotações diz o erro; o menu fica só com as marcas */}
 if(!box.isConnected||panel.path!==path)return;
 paint(notes.filter(note=>note?.ref?.path===path));
}

function notesSection(panel,notes){
 const section=document.createElement('div');
 section.className='nav-section';
 const title=document.createElement('h4');
 title.textContent=t('study.notes');
 section.append(title);
 for(const note of notes.slice(0,MENU_NOTES)){
  const page=Math.max(1,Number(note.ref.page)||1);
  const button=document.createElement('button');
  button.type='button';button.className='nav-note';
  const text=document.createElement('span'),where=document.createElement('small');
  text.textContent=String(note.note||note.quote||'');where.textContent=`${t('annot.pageShort')} ${page}`;
  button.append(text,where);
  button.addEventListener('click',()=>panel.goto(page));
  section.append(button);
 }
 /* Passou do que cabe no menu: o resto está na lista de Anotações. */
 if(notes.length>MENU_NOTES){
  const all=document.createElement('button');
  all.type='button';all.textContent=t('annot.seeAll',{count:notes.length});
  all.addEventListener('click',()=>void openPdfNotes().catch(error=>toast(error.message)));
  section.append(all);
 }
 return section;
}

/* Depois de gravar: o ícone de cada folha e a lista do menu aberto. */
function repaintMarks(){
 for(const panel of S.panels||[]){
  panel.paintMark();
  if(panel.openPop==='marks')void fillMarksMenu(panel);
 }
}

/** Marca ou desmarca a página aberta. O nome sai do arquivo e da página.
 * @param {any} panel @returns {Promise<void>} */
export async function markPage(panel){
 if(!panel?.path)return;
 const page=panel.page||1;
 const here=(navigationState.bookmarks||[]).filter(item=>item?.path===panel.path&&Number(item.page)===page);
 if(!here.length)return saveBookmark({mode:'add',item:{name:`${suggestedName(panel).slice(0,48)}, ${t('annot.pageShort')} ${page}`,path:panel.path,page}});
 for(const item of here)await saveBookmark({mode:'remove',item});
}

/* ---------- favorito nomeado ---------- */

function baseName(path){return String(path||'').split(/[/\\]/).pop()||'';}
function suggestedName(panel){
 const entry=(navigationState.library||[]).find(p=>String(p.path||'')===String(panel?.path||''));
 const label=String(entry?.name||baseName(panel?.path)||'').replace(/\.pdf$/i,'').trim();
 return label||'Favorito';
}

/* O favorito nasce do leitor que pediu (o menu de marcas dele): com
   dois PDFs abertos, guarda a página do painel CERTO, não a do primeiro. */
export function markPageNamed(panel){
 if(!panel?.path){toast(message('pdf.nav.openFirst'));return;}
 const dialog=$('#bookmark-dialog');
 if(!dialog)return;
 const name=suggestedName(panel);
 renderBookmark(name,pdfnavCore.bookmarkDialogHint(name,wholeNat(panel.page,1)));
 dialog._panel=panel;
 /* O Esc não muda o `returnValue`: sem isto valeria o Guardar da vez anterior. */
 dialog.returnValue='';
 dialog.showModal();
}

async function saveBookmark(payload){
 try{
  const saved=await window.desk.bookmarksSave({...payload,courseId:S.currentCourseId});
  navigationState.bookmarks=Array.isArray(saved)?saved:[];
  repaintMarks();
 }catch(err){toast(err.message);}
}

/* O diálogo do favorito é um `<dialog>` do index.html; o miolo vem do núcleo
   (`core/dialogsview.bend`) e o salvar é do host, como no Encerrar. */
$('#bookmark-dialog')?.addEventListener('close',event=>{
 const dialog=event.currentTarget;
 if(dialog.returnValue!=='ok')return;
 const panel=dialog._panel;
 if(!panel?.path)return;
 saveBookmark({mode:'add',item:{name:dialog.querySelector('#bookmark-name')?.value||'',path:panel.path,page:panel.page||1}});
});

const navHandlers={
 OpenBookmark:event=>{const button=event.currentTarget;openRef('',Number(button.dataset.page)||1,button.dataset.path||'');},
 /* O `data-id` da linha dá a POSIÇÃO na lista da tela; o registro removido é
    que vai pela IPC (a lista é filtrada, então a posição não identifica nada no
    arquivo). */
 RemoveBookmark:event=>{
  const item=(navigationState.bookmarks||[])[Number(event.currentTarget.dataset.id)];
  if(item)saveBookmark({mode:'remove',item});
 },
 OpenOutline:event=>{const button=event.currentTarget;const panel=panelOfNode(button);if(panel)openRef('',Number(button.dataset.page)||1,panel.path||'');}
};

/* Clique na citação: o handler delegado fica no `nav-loader.mjs` (estático),
   porque este módulo só carrega no primeiro uso — ali ele vale desde o boot. */
