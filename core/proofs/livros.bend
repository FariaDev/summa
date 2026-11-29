import Base
import ../laws/livros.bend as Laws
import ../livros.bend as L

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
