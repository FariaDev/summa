// @ts-check
/* Acessor do campo do Composer (#56). O campo é o `<summa-composer>` definido
   em composer-field-element.mjs, por cima do CodeMirror; quem lê ou escreve o
   texto passa por aqui, sem importar o editor (os testes de Node importam os
   módulos que usam o campo). O `#prompt` continua sendo o nó editável e focável
   dentro dele: é o que o leitor de tela e o foco enxergam. */

/** @typedef {HTMLElement & {value:string, selectionStart:number, selectionEnd:number, placeholder:string, setSelectionRange:(start:number,end:number)=>void, insertText:(text:string)=>void}} ComposerField */

export const COMPOSER_FIELD_ID='composer-field';

/**
 * O campo do Composer da janela, ou `null` fora dela.
 * @param {Document} [doc]
 * @returns {ComposerField|null}
 * @example composerField()?.value // texto digitado, com o LaTeX como foi escrito
 */
export function composerField(doc=document){
 return /** @type {ComposerField|null} */ (doc.getElementById(COMPOSER_FIELD_ID));
}

/**
 * O texto digitado no Composer ('' fora da janela).
 * @param {Document} [doc]
 * @returns {string}
 * @example composerText().trim() // '' com o campo vazio
 */
export function composerText(doc=document){
 return composerField(doc)?.value||'';
}

/**
 * Troca o texto do Composer como o código trocava o `value` do <textarea>: sem
 * `input` e com o cursor no fim. Sem campo (fora da janela) não faz nada.
 * @param {string} text
 * @param {Document} [doc]
 * @returns {void}
 * @example setComposerText('') // esvazia o campo depois do envio
 */
export function setComposerText(text,doc=document){
 const field=composerField(doc);
 if(field)field.value=String(text??'');
}

/**
 * Troca o texto entre `from` e `to` como quem digita: o ⌘Z desfaz a inserção e
 * o que já estava escrito continua com o desfazer dele. O cursor fica no fim do
 * trecho. Campo sem editor (testes de Node) recebe o `value` inteiro.
 * @param {ComposerField} field @param {number} from @param {number} to @param {string} text
 * @returns {void}
 * @example replaceComposerRange(field,field.value.length,field.value.length,'> trecho')
 */
export function replaceComposerRange(field,from,to,text){
 if(typeof field.insertText!=='function'){field.value=field.value.slice(0,from)+text+field.value.slice(to);return;}
 field.setSelectionRange(from,to);
 field.insertText(text);
}

/**
 * Põe um pedido pronto no Composer. O que o aluno já escrevia fica, e o pedido
 * entra embaixo; repetir o mesmo pedido não o duplica.
 * @param {string} text
 * @param {Document} [doc]
 * @returns {string} o texto que ficou no campo
 * @example addComposerText('Monte um plano para a P1')
 */
export function addComposerText(text,doc=document){
 const field=composerField(doc),typed=composerText(doc).trimEnd(),added=String(text??'').replace(/\r\n?/g,'\n');
 const tail=!typed?added:typed.endsWith(added.trim())?'':`\n\n${added}`;
 const full=typed+tail;
 if(field&&full!==field.value)replaceComposerRange(field,typed.length,field.value.length,tail);
 return full;
}
