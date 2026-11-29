import Base
import ../livros.bend as L

# Lei 2: avancar escolhe o maior ponto segundo a ordem lexicográfica de depois.
law ponto_anterior_se_nao_avanca:
  for anterior: L.Ponto
  for novo: L.Ponto
  for h: {L.depois(novo, anterior) == False{} : Bool}
  {L.avancar(anterior, novo) == anterior : L.Ponto}

law ponto_novo_se_avanca:
  for anterior: L.Ponto
  for novo: L.Ponto
  for h: {L.depois(novo, anterior) == True{} : Bool}
  {L.avancar(anterior, novo) == novo : L.Ponto}

law ponto_nao_recua_pagina:
  {L.avancar(L.Ponto{6, 2}, L.Ponto{5, 19}) == L.Ponto{6, 2} : L.Ponto}

law ponto_nao_recua_passo:
  {L.avancar(L.Ponto{6, 2}, L.Ponto{6, 1}) == L.Ponto{6, 2} : L.Ponto}

# Lei 6: o chip usa o ponto exibido, não o ponto máximo lido.
law chip_leva_ponto_exibido:
  for exibido: L.Ponto
  {L.pontoDoChip(exibido) == exibido : L.Ponto}
