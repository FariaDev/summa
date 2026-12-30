// @ts-check
/* Tela: Configurações → Recursos da mesa (#settings-sec-mesa, desk/index.html:565-581;
   h3 #set-mesa = settings.sec.features :567; título/checkboxes estáticos
   #cfg-title, #cfg-desk-endDay, #cfg-desk-studyContext, #cfg-desk-calculator,
   #cfg-passivity-notice e #cfg-web-search, mais os grupos montados pelo core
   no boot — main.mjs:80). Estado travado `caderno-vazio`; escopo no diálogo
   inteiro #settings-dialog (index.html:543). */
import {criarTelaConfig} from './config-apoio.mjs';

export default criarTelaConfig({
  id: 'config-recursos',
  secao: 'mesa',
  nome: 'Configurações → Recursos da mesa (#settings-sec-mesa) no diálogo inteiro (#settings-dialog)',
});
