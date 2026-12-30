import Base
import ../quizcard.bend as Q

# ---------------------------------------------------------------------------
# Contrato dos cartões `quiz` e `perguntar` (#92). Prefixo `qc_`.
#
# As leis fixam os dois invariantes de domínio:
#   1. a resposta certa e a explicação só aparecem depois da resposta
#      (`revealAllowed`);
#   2. o resultado é enviado no máximo uma vez: `concludeCard` reserva, o
#      envio confirmado fecha e a reserva/confirmação nunca reabrem. `abortSend`
#      só volta a `NotSent` com recusa comprovada.
#
# O que não cabe aqui: leitura/escrita do cartão em disco, cálculo do acerto a
# partir das opções, texto do resultado e a interface.
# ---------------------------------------------------------------------------

def open() -> Q.Card:
  Q.newCard()

def answered() -> Q.Card:
  Q.answerCard(Q.newCard(), "b", True{})

def wrong() -> Q.Card:
  Q.answerCard(Q.newCard(), "a", False{})

def startedOf(r: Q.ConcludeResult) -> Q.Card:
  match r:
    case Q.Conclude.Start{+card}:
      card
    case _:
      Q.newCard()

def started() -> Q.Card:
  startedOf(Q.concludeCard(answered()))

def sent() -> Q.Card:
  Q.confirmSend(started())

def resultName(r: Q.ConcludeResult) -> String:
  match r:
    case Q.Conclude.Start{_}:
      "start"
    case Q.Conclude.NeedsAnswer{}:
      "needs"
    case Q.Conclude.Dismissed{}:
      "dismissed"
    case Q.Conclude.Already{}:
      "already"

# ---------- resposta certa escondida ----------

law qc_open_hides:
  {Q.revealAllowed(open()) == False{} : Bool}

law qc_answered_reveals:
  {Q.revealAllowed(answered()) == True{} : Bool}

law qc_wrong_also_reveals:
  {Q.revealAllowed(wrong()) == True{} : Bool}

def choiceOf(card: Q.Card) -> String:
  match card:
    case Q.Card{_, _, _, _, +choice}:
      choice

def correctOf(card: Q.Card) -> Bool:
  match card:
    case Q.Card{_, +correct, _, _, _}:
      correct

law qc_answer_keeps_choice:
  {choiceOf(Q.answerCard(open(), "x", False{})) == "x" : String}

# ---------- envio no máximo uma vez ----------

law qc_conclude_open_needs_answer:
  {resultName(Q.concludeCard(open())) == "needs" : String}

law qc_conclude_answered_starts:
  {resultName(Q.concludeCard(answered())) == "start" : String}

law qc_start_is_sending:
  {Q.sendName(started()) == "sending" : String}

law qc_conclude_sending_already:
  {resultName(Q.concludeCard(started())) == "already" : String}

law qc_confirm_sends:
  {Q.sendName(Q.confirmSend(started())) == "sent" : String}

law qc_conclude_sent_already:
  {resultName(Q.concludeCard(sent())) == "already" : String}

law qc_confirm_sent_keeps:
  {Q.sendName(Q.confirmSend(sent())) == "sent" : String}

law qc_abort_proven_returns:
  {Q.sendName(Q.abortSend(started(), True{})) == "notSent" : String}

law qc_abort_unproven_keeps:
  {Q.sendName(Q.abortSend(started(), False{})) == "sending" : String}

law qc_abort_sent_keeps:
  {Q.sendName(Q.abortSend(sent(), True{})) == "sent" : String}

law qc_confirm_after_abort_keeps:
  {Q.sendName(Q.confirmSend(Q.abortSend(started(), True{}))) == "notSent" : String}

# ---------- dispensar e resposta travada ----------

law qc_dismiss_blocks_result:
  {resultName(Q.concludeCard(Q.dismissCard(answered()))) == "dismissed" : String}

law qc_dismiss_sent_keeps_send:
  {Q.sendName(Q.dismissCard(sent())) == "sent" : String}

law qc_answer_after_sent_keeps:
  {choiceOf(Q.answerCard(sent(), "a", False{})) == "b" : String}

law qc_answered_stays_correct:
  {correctOf(Q.answerCard(answered(), "a", False{})) == True{} : Bool}

# ---------- cartão válido (#534) ----------

law qc_cartao_valido_aceito:
  {Q.cartaoValido(["a", "b"], "b") == True{} : Bool}

law qc_cartao_com_alternativa_vazia_recusado:
  {Q.cartaoValido(["", "b"], "b") == False{} : Bool}

law qc_cartao_com_alternativa_branca_recusado:
  {Q.cartaoValido(["\u{00A0}", "b"], "b") == False{} : Bool}

law qc_cartao_rotulos_brancos_recusado:
  {Q.cartaoValidoComRotulos(["\u{2003}", "dois"], ["v1", "v2"], "v2") == False{} : Bool}

law qc_cartao_com_alternativa_repetida_recusado:
  {Q.cartaoValido(["a", "a"], "a") == False{} : Bool}

law qc_cartao_sem_resposta_certa_recusado:
  {Q.cartaoValido(["a", "b"], "c") == False{} : Bool}

law qc_cartao_com_alternativa_equivalente_recusado:
  {Q.cartaoValido(["A", "a"], "A") == False{} : Bool}

law qc_cartao_com_rotulos_e_valores_aceito:
  {Q.cartaoValidoComRotulos(["um", "dois"], ["v1", "v2"], "v2") == True{} : Bool}

law qc_cartao_com_rotulos_repetidos_recusado:
  {Q.cartaoValidoComRotulos(["a", "a"], ["v1", "v2"], "v2") == False{} : Bool}

law qc_cartao_com_rotulos_exatos_distintos_aceito:
  {Q.cartaoValidoComRotulos(["A", "a"], ["v1", "v2"], "v2") == True{} : Bool}

law qc_cartao_com_valores_repetidos_recusado:
  {Q.cartaoValidoComRotulos(["um", "dois"], ["v1", "v1"], "v1") == False{} : Bool}

law qc_cartao_com_valores_exatos_distintos_aceito:
  {Q.cartaoValidoComRotulos(["um", "dois"], ["A", "a"], "a") == True{} : Bool}

law qc_cartao_com_tamanhos_diferentes_recusado:
  {Q.cartaoValidoComRotulos(["um"], ["v1", "v2"], "v1") == False{} : Bool}

law qc_cartao_com_rotulos_sem_certa_recusado:
  {Q.cartaoValidoComRotulos(["um", "dois"], ["v1", "v2"], "v3") == False{} : Bool}
