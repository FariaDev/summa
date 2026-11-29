import Base
import ../livros.bend as L

# Lei 1: nem uma tentativa abre páginas além do limite; respostas exigem tentativa.
law pagina_adiantada_recusada:
  for pagina: U32
  for limite: U32
  for passo: U32
  for resposta: Bool
  for tentou: Bool
  for h: {U32.is_gt(pagina, limite) == True{} : Bool}
  {L.podeLer(pagina, L.Ponto{limite, passo}, resposta, tentou) == False{} : Bool}

law resposta_sem_tentativa_recusada:
  for pagina: U32
  for limite: U32
  for passo: U32
  for h: {U32.is_gt(pagina, limite) == False{} : Bool}
  {L.podeLer(pagina, L.Ponto{limite, passo}, True{}, False{}) == False{} : Bool}

law resposta_com_tentativa_liberada:
  for pagina: U32
  for limite: U32
  for passo: U32
  for h: {U32.is_gt(pagina, limite) == False{} : Bool}
  {L.podeLer(pagina, L.Ponto{limite, passo}, True{}, True{}) == True{} : Bool}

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
