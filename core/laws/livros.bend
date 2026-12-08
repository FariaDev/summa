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

law apendice_sem_tentativa_fechado:
  for pagina: U32
  for limite: U32
  for passo: U32
  for h: {U32.is_gt(pagina, limite) == False{} : Bool}
  {L.podeLerResposta(pagina, L.Ponto{limite, passo}, 0) == False{} : Bool}

# Leis 3 e 4: resposta só após tentar; dica sem resposta e dentro da cota.
law resposta_invisivel_sem_tentativa:
  {L.respostaVisivel(0) == False{} : Bool}

law resposta_visivel_com_tentativa:
  for n: U32
  for h: {U32.is_gt(n, 0) == True{} : Bool}
  {L.respostaVisivel(n) == True{} : Bool}

law dica_acima_da_cota_recusada:
  for n: U32
  for dica: String
  for resposta: String
  for h: {U32.is_lt(n, 3) == False{} : Bool}
  {L.aceitaDica(n, dica, resposta) == False{} : Bool}

law dica_com_resposta_recusada:
  for n: U32
  for dica: String
  for resposta: String
  for h: {String.contains(dica, resposta) == True{} : Bool}
  {L.aceitaDica(n, dica, resposta) == False{} : Bool}

law terceira_dica_vai_ao_caderno:
  {L.revisaExercicio(False{}, False{}, 3) == True{} : Bool}

law tentativa_errada_vai_ao_caderno:
  for n: U32
  {L.revisaExercicio(True{}, False{}, n) == True{} : Bool}

law ver_resposta_vai_ao_caderno:
  {L.revisaExercicio(False{}, True{}, 0) == True{} : Bool}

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

# Lei 5: só a pergunta pendente limita o avanço; erro e pulo vão ao Caderno.
law pergunta_pendente_para_no_fim:
  for fim: L.Ponto
  for alvo: L.Ponto
  for h: {L.depois(alvo, fim) == True{} : Bool}
  {L.revelarNaSecao(True{}, fim, alvo) == fim : L.Ponto}

law pergunta_gerando_para_no_fim:
  for fim: L.Ponto
  for alvo: L.Ponto
  for h: {L.depois(alvo, fim) == True{} : Bool}
  {L.revelarNaSecao(L.quizPendente(True{}, False{}, False{}), fim, alvo) == fim : L.Ponto}

law pergunta_resolvida_libera:
  for fim: L.Ponto
  for alvo: L.Ponto
  {L.revelarNaSecao(L.quizPendente(False{}, False{}, False{}), fim, alvo) == alvo : L.Ponto}

law erro_vai_ao_caderno:
  {L.revisaSecao(L.Secao.Erro{}) == True{} : Bool}

law pulo_vai_ao_caderno:
  {L.revisaSecao(L.Secao.Pulo{}) == True{} : Bool}

law acerto_nao_vai_ao_caderno:
  {L.revisaSecao(L.Secao.Acerto{}) == False{} : Bool}

# Lei 6: o chip usa o ponto exibido, não o ponto máximo lido.
law chip_leva_ponto_exibido:
  for exibido: L.Ponto
  {L.pontoDoChip(exibido) == exibido : L.Ponto}

# Lei 7: marcador só entra com o título conferido na página de destino (ou
# vizinha); página sem texto não é motivo para descartar.
law marcador_conferido_entra:
  {L.manterMarcador(True{}, False{}) == True{} : Bool}

law marcador_errado_sai:
  {L.manterMarcador(False{}, False{}) == False{} : Bool}

law marcador_sem_texto_fica:
  {L.manterMarcador(False{}, True{}) == True{} : Bool}

# Lei 8: a maioria ESTRITA de marcadores errados derruba o outline; metade ou
# menos mantém os certos e descarta só os errados.
law maioria_errada_derruba_outline:
  for falhas: U32
  for total: U32
  for h: {U32.is_gt(U32.add(falhas, falhas), total) == True{} : Bool}
  {L.maioriaFalhou(falhas, total) == True{} : Bool}

law metade_errada_nao_derruba:
  for falhas: U32
  for total: U32
  for h: {U32.is_gt(U32.add(falhas, falhas), total) == False{} : Bool}
  {L.maioriaFalhou(falhas, total) == False{} : Bool}

# Lei 9: o par cruzado é a troca de páginas do outline. A página em branco
# antes do capítulo não forma par: só o primeiro título casa no destino do
# segundo, e o segundo casa no próprio destino.
law par_cruzado_recusa:
  {L.parCruzado(2, 1, 1, 2) == True{} : Bool}

law par_cruzado_pagina_em_branco_nao_recusa:
  {L.parCruzado(2, 3, 3, 3) == False{} : Bool}

law par_cruzado_destinos_certos_nao_recusa:
  {L.parCruzado(2, 2, 3, 3) == False{} : Bool}

law par_cruzado_um_lado_nao_recusa:
  {L.parCruzado(2, 1, 3, 3) == False{} : Bool}

# Dois marcadores na MESMA página (capítulo e subseção, por exemplo) não são
# troca: o destino é o mesmo dos dois lados.
law par_cruzado_mesmo_destino_nao_recusa:
  {L.parCruzado(5, 5, 5, 5) == False{} : Bool}
