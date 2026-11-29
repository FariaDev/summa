import Base
import ../laws/livros.bend as Laws
import ../livros.bend as L

def Laws.pagina_adiantada_recusada(pagina, limite, passo, resposta, tentou, h):
  %Equal.sym(Bool, U32.is_gt(pagina, limite), True{}, h) : {L.podeLerAntesDoLimite(_, resposta, tentou) == False{} : Bool}
  {==}

def Laws.resposta_sem_tentativa_recusada(pagina, limite, passo, h):
  %Equal.sym(Bool, U32.is_gt(pagina, limite), False{}, h) : {L.podeLerAntesDoLimite(_, True{}, False{}) == False{} : Bool}
  {==}

def Laws.resposta_com_tentativa_liberada(pagina, limite, passo, h):
  %Equal.sym(Bool, U32.is_gt(pagina, limite), False{}, h) : {L.podeLerAntesDoLimite(_, True{}, True{}) == True{} : Bool}
  {==}

def Laws.ponto_anterior_se_nao_avanca(anterior, novo, h):
  %Equal.sym(Bool, L.depois(novo, anterior), False{}, h) : {L.avancar.quando(_, anterior, novo) == anterior : L.Ponto}
  {==}

def Laws.ponto_novo_se_avanca(anterior, novo, h):
  %Equal.sym(Bool, L.depois(novo, anterior), True{}, h) : {L.avancar.quando(_, anterior, novo) == novo : L.Ponto}
  {==}

def Laws.ponto_nao_recua_pagina():
  {==}

def Laws.ponto_nao_recua_passo():
  {==}

def Laws.chip_leva_ponto_exibido(exibido):
  {==}

def Laws.pergunta_pendente_para_no_fim(fim, alvo, h):
  %Equal.sym(Bool, L.depois(alvo, fim), True{}, h) : {L.portaoDaSecao(_, fim, alvo) == fim : L.Ponto}
  {==}

def Laws.pergunta_resolvida_libera(fim, alvo):
  {==}

def Laws.erro_vai_ao_caderno():
  {==}

def Laws.pulo_vai_ao_caderno():
  {==}

def Laws.acerto_nao_vai_ao_caderno():
  {==}
