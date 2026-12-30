import Base
import ../msg.bend as M
import ../pending.bend as P
import ../agentdelivery.bend as D

# ---------------------------------------------------------------------------
# Contrato da fila guardada no disco (Mesa). Prefixo `pending_`.
#
# As leis fecham em valores concretos: `String.length`/`String.trim` de uma
# variável livre não reduzem, então o que se prova é o caso que importa —
# texto vazio, texto acima do teto, índice no limite e os dois lados do teto
# de bytes.
# ---------------------------------------------------------------------------

# ---------- página ----------

law pending_page_zero:
  {P.pageOf(0n) == 1n : Nat}

law pending_page_kept:
  {P.pageOf(7n) == 7n : Nat}

# ---------- vale guardar? ----------

law pending_keep_text:
  {P.keepItem("oi", 0n) == True{} : Bool}

law pending_keep_image:
  {P.keepItem("", 1n) == True{} : Bool}

law pending_drop_empty:
  {P.keepItem("", 0n) == False{} : Bool}

law pending_drop_blank:
  {P.keepItem("   ", 0n) == False{} : Bool}

# ---------- corte do texto ----------

law pending_cut_keeps:
  {P.cutText("abc", 5n) == "abc" : String}

law pending_cut_exact:
  {P.cutText("abc", 3n) == "abc" : String}

law pending_cut_cuts:
  {P.cutText("abcdef", 3n) == "abc" : String}

# ---------- teto de itens (os primeiros ficam) ----------

law pending_keep_first:
  {P.keepAt(0n) == True{} : Bool}

law pending_keep_last:
  {P.keepAt(49n) == True{} : Bool}

law pending_drop_over:
  {P.keepAt(50n) == False{} : Bool}

# ---------- guarda ligada na carga ----------

law pending_held_by_stored:
  {P.heldOnLoad(True{}, False{}) == True{} : Bool}

law pending_held_by_recovered:
  {P.heldOnLoad(False{}, True{}) == True{} : Bool}

law pending_held_both:
  {P.heldOnLoad(True{}, True{}) == True{} : Bool}

law pending_held_none:
  {P.heldOnLoad(False{}, False{}) == False{} : Bool}

# ---------- teto de bytes do arquivo ----------

law pending_stored_bytes:
  {P.maxStoredBytes() == (40 * 1024 * 1024 : U32) : U32}

law pending_stored_fits:
  {P.overStored((40 * 1024 * 1024 : U32)) == False{} : Bool}

law pending_stored_over:
  {P.overStored((41943041 : U32)) == True{} : Bool}

law pending_retry_limit:
  {P.maxAutoRetries() == 3n : Nat}
law pending_retry_safe:
  {P.retryAllowed(True{}, True{}) == True{} : Bool}
law pending_retry_ambiguous:
  {P.retryAllowed(False{}, True{}) == False{} : Bool}
law pending_retry_exhausted:
  {P.retryAllowed(True{}, False{}) == False{} : Bool}
law pending_retry_first:
  {P.retryDelay(1n) == 2000 : U32}
law pending_retry_second:
  {P.retryDelay(2n) == 4000 : U32}
law pending_retry_third:
  {P.retryDelay(3n) == 8000 : U32}
law pending_retry_outside:
  {P.retryDelay(4n) == 0 : U32}

# ---------- enviar com o tutor desligado (ticket #18) ----------

law pending_kept_off_text:
  {P.keptWhileOff(False{}, False{}, False{}, "oi", 0n) == True{} : Bool}
law pending_kept_off_image_only:
  {P.keptWhileOff(False{}, False{}, False{}, "", 1n) == True{} : Bool}
law pending_kept_off_blank:
  {P.keptWhileOff(False{}, False{}, False{}, "   ", 0n) == False{} : Bool}
law pending_kept_off_connected:
  {P.keptWhileOff(True{}, False{}, False{}, "oi", 0n) == False{} : Bool}
law pending_kept_off_busy:
  {P.keptWhileOff(False{}, True{}, False{}, "oi", 0n) == False{} : Bool}
law pending_kept_off_command:
  {P.keptWhileOff(False{}, False{}, True{}, "/compact", 0n) == False{} : Bool}

law pending_label_kept_one:
  {P.stripLabel(False{}, True{}, False{}, "1", "Na fila") == M.msg("pending.kept") : String}
law pending_label_kept_many:
  {P.stripLabel(False{}, True{}, True{}, "3", "Na fila · 3") == M.msg1("pending.keptMany", "count", "3") : String}
law pending_label_plain_when_answering:
  {P.stripLabel(False{}, False{}, False{}, "1", "Na fila") == "Na fila" : String}
law pending_label_recovered_wins:
  {P.stripLabel(True{}, True{}, False{}, "1", "Recuperadas") == "Recuperadas" : String}

law pending_answered_now:
  {P.tutorAnswered(False{}, True{}) == True{} : Bool}
law pending_answered_already:
  {P.tutorAnswered(True{}, True{}) == False{} : Bool}
law pending_answered_dropped:
  {P.tutorAnswered(True{}, False{}) == False{} : Bool}
law pending_answered_still_off:
  {P.tutorAnswered(False{}, False{}) == False{} : Bool}

law pending_hold_after_answer_uncertain:
  {P.holdAfterAnswer(False{}, False{}, True{}, False{}) == True{} : Bool}
law pending_hold_after_answer_cancelled:
  {P.holdAfterAnswer(False{}, False{}, False{}, True{}) == True{} : Bool}
law pending_hold_after_answer_free:
  {P.holdAfterAnswer(False{}, False{}, False{}, False{}) == False{} : Bool}
law pending_hold_after_answer_busy:
  {P.holdAfterAnswer(True{}, False{}, True{}, True{}) == False{} : Bool}
law pending_hold_after_answer_permission:
  {P.holdAfterAnswer(False{}, True{}, True{}, False{}) == False{} : Bool}

# Sem uma espera que termina sozinha, o retorno do tutor segura a fila ou
# permite avançar, nunca os dois.
law pending_hold_or_advance_after_answer:
  for uncertain: Bool
  for cancelled: Bool
  {P.holdAfterAnswer(False{}, False{}, uncertain, cancelled) ==
    Bool.not(D.mayAdvanceQueue(False{}, False{}, uncertain, cancelled)) : Bool}

law pending_wait_after_answer_busy:
  for permission: Bool
  for uncertain: Bool
  for cancelled: Bool
  {Bool.or(P.holdAfterAnswer(True{}, permission, uncertain, cancelled),
    D.mayAdvanceQueue(True{}, permission, uncertain, cancelled)) == False{} : Bool}

law pending_wait_after_answer_permission:
  for uncertain: Bool
  for cancelled: Bool
  {Bool.or(P.holdAfterAnswer(False{}, True{}, uncertain, cancelled),
    D.mayAdvanceQueue(False{}, True{}, uncertain, cancelled)) == False{} : Bool}

law pending_rehold_after_send_refused:
  {P.reholdAfterSend(True{}, False{}) == True{} : Bool}
law pending_rehold_after_send_accepted:
  {P.reholdAfterSend(True{}, True{}) == False{} : Bool}
law pending_rehold_after_send_not_held_refused:
  {P.reholdAfterSend(False{}, False{}) == False{} : Bool}
law pending_rehold_after_send_not_held_accepted:
  {P.reholdAfterSend(False{}, True{}) == False{} : Bool}
