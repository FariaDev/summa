// @ts-check
/* Tela: Configurações → Matérias (#settings-sec-materias, desk/index.html:551-557;
   h3 #set-materias = settings.sec.courses :553; linhas de matéria em
   dialogsview.core.js:1161-1185 e "+" #cfg-add-course :554). Estado travado
   `caderno-vazio`; escopo no diálogo inteiro #settings-dialog (index.html:543).
   A pasta sintética longa do curso mantém igual o trecho encurtado do campo de
   caminho (ver config-apoio.mjs). */
import {PASTA_CURSO_MATERIAS, criarTelaConfig} from './config-apoio.mjs';

export default criarTelaConfig({
  id: 'config-materias',
  secao: 'materias',
  nome: 'Configurações → Matérias (#settings-sec-materias) no diálogo inteiro (#settings-dialog)',
  opcoesEstado: {pastaCurso: PASTA_CURSO_MATERIAS},
});
