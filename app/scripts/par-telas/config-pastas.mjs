// @ts-check
/* Tela: Configurações → Pastas e programas (#settings-sec-pastas, desk/index.html:604-656;
   h3 #set-pastas = settings.sec.folders :606; #cfg-vault, #cfg-conferir
   (conferir.mjs:47-61), painel de provedores #cfg-opencode-providers (:634,
   fake nos dois lados via opcoesAmbienteDaTela) e modelos gratuitos
   #cfg-free-models, assentados antes do despejo). Estado travado
   `caderno-vazio`; vault sintético curto '/sintetico/cofre' (sem encurtamento
   por medida, ver config-apoio.mjs); escopo no diálogo inteiro
   #settings-dialog (index.html:543). */
import {COFRE_PASTAS, criarTelaConfig} from './config-apoio.mjs';

export default criarTelaConfig({
  id: 'config-pastas',
  secao: 'pastas',
  nome: 'Configurações → Pastas e programas (#settings-sec-pastas) no diálogo inteiro (#settings-dialog)',
  opcoesEstado: {vaultPath: COFRE_PASTAS},
});
