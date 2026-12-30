// @ts-check
/* Tela: Configurações → Aparência e avisos com a interface em inglês
   (#settings-sec-avisos, desk/index.html:582-603; h3 #set-avisos =
   settings.sec.appearance -> "Appearance and notices", en.json:2531). Semente
   virgem de idioma (`semUiLanguage: true`, sem uiLanguage no desk.json/estado.json)
   e locale do sistema en-US (-AppleLanguages + LANG/LC_ALL), como menu-en.mjs;
   Estado travado `caderno-vazio`; escopo no diálogo inteiro #settings-dialog
   (index.html:543); validador exige os rótulos em inglês e recusa os em
   português. */
import {criarTelaConfig} from './config-apoio.mjs';

export default criarTelaConfig({
  id: 'config-en',
  secao: 'avisos',
  idioma: 'en',
  localeSistema: 'en-US',
  nome: 'Configurações → Aparência e avisos em inglês (Appearance and notices) no diálogo inteiro',
  opcoesEstado: {semUiLanguage: true},
});
