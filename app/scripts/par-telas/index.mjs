// @ts-check
/* Registro das definições de tela do roteiro `capturar-par-tela.mjs`. Cada
   definição declara estado travado, semente/opções existentes do módulo,
   escopo no despejo, fluxo fiel (CDP) e porte (um único lançamento de gestos). */
import atividadeChat from './atividade-chat.mjs';
import backup from './backup.mjs';
import backupCompartilhar from './backup-compartilhar.mjs';
import backupPrevia from './backup-previa.mjs';
import backupRestaurar from './backup-restaurar.mjs';
import busca from './busca.mjs';
import cadernoVazio from './caderno-vazio.mjs';
import configAbas from './config-abas.mjs';
import configAparencia from './config-aparencia.mjs';
import configEn from './config-en.mjs';
import configLeitores from './config-leitores.mjs';
import configMaterias from './config-materias.mjs';
import configPastas from './config-pastas.mjs';
import configRecursos from './config-recursos.mjs';
import leitores from './leitores.mjs';
import livrosArxiv from './livros-arxiv.mjs';
import livrosEstante from './livros-estante.mjs';
import livrosIndice from './livros-indice.mjs';
import livrosLeitura from './livros-leitura.mjs';
import marcas from './marcas.mjs';
import marcasForm from './marcas-form.mjs';
import materiasCofre from './materias-cofre.mjs';
import menuEn from './menu-en.mjs';
import menuPt from './menu-pt.mjs';
import notas from './notas.mjs';
import opencodeChip from './opencode-chip.mjs';
import opencodePopover from './opencode-popover.mjs';
import opencodeProvedores from './opencode-provedores.mjs';
import opencodeProvedoresConectado from './opencode-provedores-conectado.mjs';
import peca from './peca.mjs';
import phoneStopped from './phone-stopped.mjs';
import planoEstudo from './plano-estudo.mjs';
import planoVazio from './plano-vazio.mjs';
import revisoes from './revisoes.mjs';
import rodadaTravada from './rodada-travada.mjs';
import setupVirgem from './setup-virgem.mjs';
import setupVirgem1100 from './setup-virgem-1100.mjs';
import sidechatChip from './sidechat-chip.mjs';
import sidechatLateral from './sidechat-lateral.mjs';
import tutorDesligado from './tutor-desligado.mjs';
import tutorDesligadoFoco from './tutor-desligado-foco.mjs';
import tutorDesligadoLigar from './tutor-desligado-ligar.mjs';
import tutorLado from './tutor-lado.mjs';
import tutorMesa from './tutor-mesa.mjs';
import tutorSessao from './tutor-sessao.mjs';
import tutorSessaoClamp from './tutor-sessao-clamp.mjs';
import tutorState from './tutor-state.mjs';

export const TELAS = Object.freeze({
  'atividade-chat': atividadeChat,
  backup,
  'backup-compartilhar': backupCompartilhar,
  'backup-previa': backupPrevia,
  'backup-restaurar': backupRestaurar,
  busca,
  'caderno-vazio': cadernoVazio,
  'config-abas': configAbas,
  'config-aparencia': configAparencia,
  'config-en': configEn,
  'config-leitores': configLeitores,
  'config-materias': configMaterias,
  'config-pastas': configPastas,
  'config-recursos': configRecursos,
  leitores,
  'livros-arxiv': livrosArxiv,
  'livros-estante': livrosEstante,
  'livros-indice': livrosIndice,
  'livros-leitura': livrosLeitura,
  marcas,
  'marcas-form': marcasForm,
  'materias-cofre': materiasCofre,
  'menu-en': menuEn,
  'menu-pt': menuPt,
  notas,
  'opencode-chip': opencodeChip,
  'opencode-popover': opencodePopover,
  'opencode-provedores': opencodeProvedores,
  'opencode-provedores-conectado': opencodeProvedoresConectado,
  peca,
  'phone-stopped': phoneStopped,
  'plano-estudo': planoEstudo,
  'plano-vazio': planoVazio,
  revisoes,
  'rodada-travada': rodadaTravada,
  'setup-virgem': setupVirgem,
  'setup-virgem-1100': setupVirgem1100,
  'sidechat-chip': sidechatChip,
  'sidechat-lateral': sidechatLateral,
  'tutor-desligado': tutorDesligado,
  'tutor-desligado-foco': tutorDesligadoFoco,
  'tutor-desligado-ligar': tutorDesligadoLigar,
  'tutor-lado': tutorLado,
  'tutor-mesa': tutorMesa,
  'tutor-sessao': tutorSessao,
  'tutor-sessao-clamp': tutorSessaoClamp,
  'tutor-state': tutorState,
});

export const NOMES_TELAS = Object.freeze(Object.keys(TELAS));
