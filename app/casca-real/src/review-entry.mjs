// @ts-check
import {wholeNat} from './bend-nat.mjs';
import {message} from './i18n.mjs';
import {formatDate} from './ui-text.mjs';

/** O núcleo espera o registro posicional `ReviewRef` (a página é Nat).
 * @param {{name?:unknown,page?:unknown,path?:unknown,exercise?:unknown}|null} ref
 * @example coreRef({name:'Livro', page:6, path:'livro:id'});
 */
export function coreRef(ref){
 const source=ref||{};
 return {name:String(source.name||''),page:wholeNat(source.page,1),path:String(source.path||''),
  ...(source.exercise?{exercise:String(source.exercise)}:{})};
}

function savedLabel(at){
 const time=Number(at);
 if(!Number.isFinite(time)||time<=0)return '';
 const date=new Date(time);
 return formatDate(date,{day:'numeric',month:'short'});
}

/** Converte a origem da edição na chave do registro.
 * @param {Record<string, any>} item @example coreItem({question:'Pergunta'});
 */
export function coreItem(item){
 const source=item||{};
 return {
  question:String(source.question||''),
  attempt:String(source.attempt||''),
  difficulty:String(source.difficulty||''),
  ref:coreRef(source.ref)
 };
}

/** O registro como o caderno o guarda, sem os campos da agenda.
 * @param {Record<string, any>} item @example coreItemPlain({question:'Pergunta'});
 */
export function coreItemPlain(item){
 return {
  question:String(item.question||''),
  attempt:String(item.attempt||''),
  solution:String(item.solution||''),
  difficulty:String(item.difficulty||''),
  errorKind:String(item.errorKind||''),
  ref:{...coreRef(item.ref),page:Number(item.ref?.page)||1}
 };
}

function warnOf(state){
 if(state==='missing')return message('review.warn.missing');
 if(state==='outside')return message('review.warn.outside');
 return '';
}

/** Converte o item agendado no registro exibido pelo núcleo.
 * @param {Record<string, any>} item @example entryOf({question:'Pergunta'});
 */
export function entryOf(item){
 return {
  id:String(item.id||''),
  question:String(item.question||''),
  attempt:String(item.solution||item.attempt||''),
  difficulty:String(item.difficulty||''),
  ref:coreRef(item.ref),
  due:item.active!==false&&item.dueNow!==false,
  when:String(item.nextLabel||message('review.when.today')),
  saved:savedLabel(item.createdAt),
  interval:wholeNat(item.interval),
  warn:warnOf(item.refState)
 };
}
