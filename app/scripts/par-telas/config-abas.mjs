// @ts-check
/* Tela: Configurações → Abas (#settings-sec-abas, inserida antes de Recursos
   da mesa por tabs-settings.mjs:19-31,87-98; h3 #set-abas = settings.sec.tabs
   :20; prévia #cfg-tabs-preview :21 e os cinco interruptores #cfg-desk-*
   :23-27). Estado travado `caderno-vazio`; escopo no diálogo inteiro
   #settings-dialog (desk/index.html:543). */
import {criarTelaConfig} from './config-apoio.mjs';

export default criarTelaConfig({
  id: 'config-abas',
  secao: 'abas',
  nome: 'Configurações → Abas (#settings-sec-abas) no diálogo inteiro (#settings-dialog)',
});
