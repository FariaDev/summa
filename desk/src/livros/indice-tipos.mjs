// @ts-check
/**
 * Classifica uma linha pelas características tipográficas do PDF.
 * @param {{mono:boolean,corpo:number,caixa:number[]}} linha
 * @example tipoLinha({mono:true,corpo:11,caixa:[0,0,120,10]}) // 'codigo'
 */
export function tipoLinha({mono,corpo,caixa}) {
 if(mono)return 'codigo';
 if(corpo>=13)return 'titulo';
 if(corpo<10&&caixa[2]<130)return 'nota';
 return 'texto';
}
