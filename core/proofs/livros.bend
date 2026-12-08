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

def Laws.apendice_sem_tentativa_fechado(pagina, limite, passo, h):
  Laws.resposta_sem_tentativa_recusada(pagina, limite, passo, h)

def Laws.resposta_invisivel_sem_tentativa():
  {==}

def Laws.resposta_visivel_com_tentativa(n, h):
  h

def Laws.dica_acima_da_cota_recusada(n, dica, resposta, h):
  %Equal.sym(Bool, U32.is_lt(n, 3), False{}, h) : {Bool.and(_, Bool.not(String.contains(dica, resposta))) == False{} : Bool}
  {==}

def dica_sem_cota(cota: Bool) -> {Bool.and(cota, False{}) == False{} : Bool}:
  match cota:
    case True{}:
      {==}
    case False{}:
      {==}

def Laws.dica_com_resposta_recusada(n, dica, resposta, h):
  %Equal.sym(Bool, String.contains(dica, resposta), True{}, h) : {Bool.and(L.podePedirDica(n), Bool.not(_)) == False{} : Bool}
  dica_sem_cota(L.podePedirDica(n))

def Laws.terceira_dica_vai_ao_caderno():
  {==}

def Laws.tentativa_errada_vai_ao_caderno(n):
  {==}

def Laws.ver_resposta_vai_ao_caderno():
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

def Laws.pergunta_gerando_para_no_fim(fim, alvo, h):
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

def Laws.deslocamento_unico_zero():
  {==}

def Laws.deslocamento_unico_mais_um():
  {==}

def Laws.deslocamento_unico_menos_um():
  {==}

def Laws.deslocamento_minoria_nao_derruba():
  {==}

def Laws.deslocamento_dois_grupos_recusa():
  {==}

def Laws.deslocamento_fraqueza_recusa():
  {==}

def Laws.deslocamento_dois_tercos_aceita():
  {==}

def Laws.deslocamento_evidencia_insuficiente_recusa():
  {==}

def Laws.deslocamento_nenhum_verificavel():
  {==}

def Laws.paginas_ordenadas():
  {==}

def Laws.paginas_com_troca_recusa():
  {==}

def Laws.paginas_com_rotacao_recusa():
  {==}

def Laws.tres_casamentos_e_um_desconhecido():
  {==}

def Laws.secao_de_respostas_nao_abre_capitulo(nivel1, temTitulo):
  match nivel1:
    case True{}:
      match temTitulo:
        case True{}:
          {==}
        case False{}:
          {==}
    case False{}:
      {==}

def Laws.capitulo_comum_abre():
  {==}
