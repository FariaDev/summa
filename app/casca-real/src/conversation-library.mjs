// @ts-check
import {readableMath} from './readable-math.mjs';
import view from './generated/chatlibraryview.core.js';
import {icon} from '../icons.mjs';
import {build} from './view-host.mjs';
import {S,toast} from './state.mjs';
import {refreshGivenNames} from './session-labels.mjs';
import {t,text as translated,formatDate,currentLanguage,LANGUAGE_EVENT} from './ui-text.mjs';
import {displayFreeTitle} from './study/free-names.mjs';

const node=(tag,text='',className='')=>{const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el;};
const fold=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/* O título sem nome vem do main como mensagem marcada e o da sessão Livre sem título
   é gravado em português (#41): os dois se mostram no idioma da interface. */
const localizedRow=row=>({...row,title:UNTITLED.has(String(row.title||''))&&row.at?t('session.dated',{when:libraryDate(row.at)}):displayFreeTitle(withoutContext(translated(String(row.title||'')))),courseName:translated(String(row.courseName||''))});
const UNTITLED=new Set(['Sessão sem título','Untitled session']);
/* A data da fileira: sem o ano no ano corrente, com o ano fora dele
   (auditoria de UI/UX, rodada 1, B3). Sem data, o texto de "sem data". */
function libraryDate(at){
 const stamp=Number(at)||0;
 if(!stamp)return t('chatlib.ui.noDate');
 const date=new Date(stamp);
 const current=date.getFullYear()===new Date().getFullYear();
 return formatDate(date,current?{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
}
/* O bloco que o app manda junto da pergunta não é texto do aluno. */
const withoutContext=text=>String(text||'').replace(/\s*\[(?:Contexto da Mesa|Desk context)\][\s\S]*$/,'').trim();
/** O trecho que ajuda a reconhecer a sessão; vazio quando só repetiria o título. */
function excerptOf(row){
 const text=readableMath(withoutContext(row.preview));
 if(!text)return t('chatlib.ui.noMessages');
 return text.replace(/\s+/g,' ').startsWith(readableMath(row.title).replace(/…$/,'').trim())&&text.length<=row.title.length+4?'':text;
}
/* Favoritar e renomear são ícones no fim da linha, com o nome na dica. */
function iconActions(article,row){
 const [favorite,rename]=article.querySelectorAll('.chat-library-row-actions button');
 for(const [button,name] of [[favorite,'star'],[rename,'pencil']]){
  if(!button)continue;
  button.title=button.textContent.replace(/^[★☆]\s*/,'').trim();button.setAttribute('aria-label',button.title);
  button.className='icon-btn';button.innerHTML=icon(name);
 }
 favorite?.setAttribute('aria-pressed',String(!!row.favorite));
}
export function initConversationLibrary({resume}){
 let dialog,rows=[],request=0;
 /* A janela é montada uma vez; ao trocar de idioma ela é refeita na próxima abertura. */
 window.addEventListener(LANGUAGE_EVENT,()=>{dialog?.remove();dialog=null;});
 function ensure(){
  if(dialog)return;
  dialog=node('dialog','','study-dialog chat-library-dialog');dialog.id='chat-library-dialog';
  dialog.setAttribute('aria-labelledby','chat-library-title');
  const title=node('h2',t('chatlib.ui.title'));title.id='chat-library-title';
  const filters=node('div','','chat-library-filters');
  const query=node('input');query.id='chat-library-query';query.type='search';query.placeholder=t('chatlib.ui.search');query.setAttribute('aria-label',t('chatlib.ui.searchAria'));
  const courses=node('select');courses.id='chat-library-course';courses.setAttribute('aria-label',t('chatlib.ui.filterCourse'));
  const topics=node('select');topics.id='chat-library-topic';topics.setAttribute('aria-label',t('chatlib.ui.filterTopic'));
  const favoriteLabel=node('label','');favoriteLabel.className='chat-library-favorite-filter';
  const favorites=node('input');favorites.type='checkbox';favorites.id='chat-library-favorites';favoriteLabel.innerHTML=icon('star');favoriteLabel.append(favorites,document.createTextNode(t('chatlib.ui.favoritesOnly')));
  const status=node('p','','study-muted');status.id='chat-library-status';status.setAttribute('role','status');
  const row=node('div','','chat-library-filter-row');row.append(courses,topics,favoriteLabel);
  filters.append(query,row);
  const list=node('div','','chat-library-list');list.id='chat-library-list';
  const close=node('button','','icon-btn dialog-close');close.innerHTML=icon('close');close.type='button';close.title=t('common.close');close.setAttribute('aria-label',t('common.close'));close.onclick=()=>dialog.close();
  const head=node('div','','study-head');head.append(title,status,close);
  dialog.append(head,filters,list);document.body.append(dialog);
  for(const input of [query,courses,topics,favorites])input.addEventListener(input===query?'input':'change',draw);
  dialog.addEventListener('close',()=>{
   /* O menu que abriu Sessões já fechou: sem isto o foco cairia no nada. */
   setTimeout(()=>{if(document.activeElement===document.body)document.querySelector('#session-title')?.focus({preventScroll:true});});
  });
 }
 function draw(){
  const course=dialog.querySelector('#chat-library-course').value,topic=dialog.querySelector('#chat-library-topic').value;
  const q=fold(dialog.querySelector('#chat-library-query').value),favorites=dialog.querySelector('#chat-library-favorites').checked;
  const filtered=rows.filter(row=>(!course||row.courseId===course)&&(!topic||row.topic===topic)&&(!favorites||row.favorite)&&(!q||fold([row.title,readableMath(row.title),row.preview,row.topic,row.courseName].join(' ')).includes(q)));
  const list=dialog.querySelector('#chat-library-list');list.replaceChildren();
  dialog.querySelector('#chat-library-status').textContent=t('chatlib.ui.count',{count:filtered.length});
  /* O nome do tutor só ajuda quando a lista mistura mais de um. */
  const engineOf=row=>({claude:'Claude Code',opencode:'OpenCode'})[row.engine]||'Pi',mixed=new Set(rows.map(engineOf)).size>1;
  for(const row of filtered){
   const date=libraryDate(row.at);
   const detail=[row.courseName,date,...(mixed?[engineOf(row)]:[])].join(' · ');
   const article=build(view.row(row.id,readableMath(row.title),detail,excerptOf(row),row.topic||'',!!row.favorite,!!row.current),{
    ResumeChat:async()=>{try{if(await resume(row)){dialog.close();}}catch(error){toast(error.message);}},
    FavoriteChat:async()=>{try{await window.desk.libraryChatUpdate({id:row.id,patch:{favorite:!row.favorite}});await refresh();focusFavorite(row.id);}catch(error){toast(error.message);}},
    LabelChat:()=>edit(row)
   });iconActions(article,row);list.append(article);
  }
  if(!filtered.length)list.append(node('p',t('chatlib.ui.noMatch'),'study-muted'));
 }
 /* `draw` troca todas as fileiras: sem devolver o foco ao botão novo da mesma conversa,
    ele cai no BODY a cada Favoritar. Se a fileira saiu do filtro, volta para a busca. */
 function focusFavorite(id){
  const button=dialog.querySelector(`.chat-library-row[data-id="${CSS.escape(id)}"] .chat-library-row-actions button`);
  (button||dialog.querySelector('#chat-library-query')).focus();
 }
 /* Renomear troca a própria linha pelos campos: Enter salva, Esc cancela sem fechar Sessões. */
 function edit(row){
  draw();
  const article=dialog.querySelector(`.chat-library-row[data-id="${CSS.escape(row.id)}"]`);if(!article)return;
  const editor=node('form','','chat-library-editor');editor.id='chat-library-editor';
  const title=node('input');title.value=row.title;title.maxLength=160;title.id='chat-library-edit-title';
  const topic=node('input');topic.value=row.topic;topic.maxLength=80;topic.id='chat-library-edit-topic';topic.placeholder=t('chatlib.ui.topicExample');
  const titleLabel=node('label',t('chatlib.ui.titleLabel'));titleLabel.htmlFor=title.id;
  const topicLabel=node('label',t('chatlib.ui.topicLabel'));topicLabel.htmlFor=topic.id;
  const actions=node('div','','study-row');const save=node('button',t('common.save'));save.type='submit';save.className='primary';
  const cancel=node('button',t('common.cancel'));cancel.type='button';const leave=()=>{draw();dialog.querySelector(`.chat-library-row[data-id="${CSS.escape(row.id)}"] .chat-library-row-actions button:last-child`)?.focus();};cancel.onclick=leave;
  editor.addEventListener('keydown',event=>{if(event.key!=='Escape'||event.isComposing)return;event.preventDefault();event.stopPropagation();leave();});
  editor.onsubmit=async event=>{event.preventDefault();if(save.disabled)return;save.disabled=true;try{await window.desk.libraryChatUpdate({id:row.id,patch:{...(title.value===row.title?{}:{title:title.value}),topic:topic.value}});void refreshGivenNames();await refresh();leave();toast(t('chatlib.ui.saved'));}catch(error){toast(error.message);}finally{save.disabled=false;}};
  actions.append(save,cancel);editor.append(titleLabel,title,topicLabel,topic,actions);article.replaceChildren(editor);article.classList.add('is-editing');title.focus();title.select();article.scrollIntoView({block:'nearest'});
 }
 async function refresh(){
  const generation=++request;const values=await window.desk.libraryChats();if(generation!==request)return;
  rows=(Array.isArray(values)?values:[]).map(localizedRow);
  const courses=dialog.querySelector('#chat-library-course'),topics=dialog.querySelector('#chat-library-topic');
  const course=courses.value,topic=topics.value;
  courses.replaceChildren(new Option(t('chatlib.ui.allCourses'),''));
  const groups=new Map(rows.map(row=>[row.courseId,row.courseName]));
  for(const [id,name] of groups)courses.add(new Option(name,id));
  courses.value=groups.has(course)?course:'';
  topics.replaceChildren(new Option(t('chatlib.ui.allTopics'),''));
  for(const value of [...new Set(rows.map(row=>row.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,currentLanguage())))topics.add(new Option(value,value));
  topics.value=[...topics.options].some(o=>o.value===topic)?topic:'';
  /* Filtro que não separa nada não aparece, e escondido não filtra. */
  const favorites=dialog.querySelector('#chat-library-favorites');
  courses.hidden=groups.size<2;if(courses.hidden)courses.value='';
  topics.hidden=new Set(rows.map(row=>row.topic||'')).size<2;if(topics.hidden)topics.value='';
  favorites.parentElement.hidden=!rows.some(row=>row.favorite);if(favorites.parentElement.hidden)favorites.checked=false;
  draw();
 }
 async function open(){
  if(document.querySelector('dialog[open]'))return;
  ensure();dialog.querySelector('#chat-library-query').value='';dialog.querySelector('#chat-library-favorites').checked=false;
  await refresh();const courses=dialog.querySelector('#chat-library-course');courses.value=!courses.hidden&&[...courses.options].some(o=>o.value===S.currentCourseId)?S.currentCourseId:'';
  dialog.querySelector('#chat-library-topic').value='';draw();dialog.showModal();dialog.querySelector('#chat-library-query').focus();
 }
 return {open};
}
