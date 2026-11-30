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
