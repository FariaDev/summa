// @ts-check
import {message} from '../../i18n.mjs';
import toolErrorModule from '../../agents/tool-error-text.cjs';

export const LIVRO_DESCRIPTION='Lê o trecho já revelado da página do livro desta conversa. O sumário vem sempre, mesmo quando a página está fechada. Não use outras ferramentas para contornar a leitura.';
export const LIVRO_FIELDS={pagina:{type:'integer',description:'Número da página física no leitor, começando em 1.'}};

/**
 * Formata a leitura e o sumário igualmente nos dois motores.
 * @param {{pagina:number,leuAte:{pagina:number,passo:number},sumario:{titulo:string,pagina:number}[],motivo?:string,texto?:string,formulas?:boolean}} dados
 * @param {string} [language]
 * @example livroText(dados,'en');
 */
export function livroText(dados,language){
 const t=(key,args)=>toolErrorModule.toolErrorText(message(key,args),language);
 const motivo=dados.motivo==='adiantada'?t('livros.mcp.adiantada',{pagina:dados.pagina,limite:dados.leuAte.pagina}):
  dados.motivo==='resposta'?t('livros.mcp.resposta',{pagina:dados.pagina}):
  dados.motivo?t('livros.mcp.pagina'):dados.texto||t('livros.mcp.semTexto');
 const aviso=dados.formulas&&dados.texto&&!dados.motivo?t('livros.mcp.formulas',{pagina:dados.pagina}):'';
 return [motivo,aviso,t('livros.mcp.sumario'),...dados.sumario.map(s=>s.pagina+' · '+s.titulo)].filter(Boolean).join('\n');
}
