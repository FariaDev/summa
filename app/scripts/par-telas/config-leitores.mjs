// @ts-check
/* Tela: Configurações → Leitores (#settings-sec-leitores, desk/index.html:558-564;
   h3 #set-leitores = settings.sec.readers :560; editor #cfg-layout em
   layout-settings.mjs:225-309 e contagem layout-readers-count.mjs). Estado
   travado `caderno-vazio`; escopo no diálogo inteiro #settings-dialog
   (index.html:543), diferente da tela `leitores` (escopo #cfg-layout). */
import {criarTelaConfig} from './config-apoio.mjs';

export default criarTelaConfig({
  id: 'config-leitores',
  secao: 'leitores',
  nome: 'Configurações → Leitores (#settings-sec-leitores) no diálogo inteiro (#settings-dialog)',
});
