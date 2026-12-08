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

# Lei 7: o maior grupo de deslocamento precisa de 3 casamentos e de 2/3 dos
# verificáveis. Um deslocamento minoritário não derruba o outline; sem
# verificável (escaneado), o outline fica.
law deslocamento_unico_zero:
  {L.deslocamentoUnico(0, 3, 0, 3) == True{} : Bool}

law deslocamento_unico_mais_um:
  {L.deslocamentoUnico(0, 0, 3, 3) == True{} : Bool}

law deslocamento_unico_menos_um:
  {L.deslocamentoUnico(3, 0, 0, 3) == True{} : Bool}

law deslocamento_minoria_nao_derruba:
  {L.deslocamentoUnico(1, 166, 0, 191) == True{} : Bool}

law deslocamento_dois_grupos_recusa:
  {L.deslocamentoUnico(1, 2, 0, 3) == False{} : Bool}

law deslocamento_fraqueza_recusa:
  {L.deslocamentoUnico(0, 6, 0, 10) == False{} : Bool}

law deslocamento_dois_tercos_aceita:
  {L.deslocamentoUnico(0, 6, 0, 9) == True{} : Bool}

law deslocamento_evidencia_insuficiente_recusa:
  {L.deslocamentoUnico(0, 2, 0, 2) == False{} : Bool}

law deslocamento_nenhum_verificavel:
  {L.deslocamentoUnico(0, 0, 0, 0) == True{} : Bool}

# Lei 8: as páginas resolvidas do outline, na ordem (pai antes do filho), não
# decrescem. Troca ou rotação de páginas viola a ordem mesmo quando o título
# aparece em outra página.
law paginas_ordenadas:
  {L.paginasOrdenadas([(1 : U32), (2 : U32), (3 : U32)]) == True{} : Bool}

law paginas_com_troca_recusa:
  {L.paginasOrdenadas([(7 : U32), (14 : U32), (3 : U32)]) == False{} : Bool}

law paginas_com_rotacao_recusa:
  {L.paginasOrdenadas([(2 : U32), (3 : U32), (1 : U32)]) == False{} : Bool}

# Lei 9: 3 casamentos + 1 desconhecido ainda tem evidência suficiente.
law tres_casamentos_e_um_desconhecido:
  {L.deslocamentoUnico(0, 3, 0, 4) == True{} : Bool}

# Lei 10: a seção de respostas não abre capítulo (#581); o capítulo comum abre.
# A lei é o que impede a prova de usar o gabarito como matéria.
law secao_de_respostas_nao_abre_capitulo:
  for nivel1: Bool
  for temTitulo: Bool
  {L.abreCapitulo(nivel1, temTitulo, True{}) == False{} : Bool}

law capitulo_comum_abre:
  {L.abreCapitulo(True{}, True{}, False{}) == True{} : Bool}
