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
