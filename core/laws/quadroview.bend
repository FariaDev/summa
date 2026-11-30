import Base
import ../quadroview.bend as Q

# Lei 1 de #223: restaurar o lugar do aluno, inclusive quando a aba sumiu.
law quadro_match_keeps:
  for tabs: List<&2, String>
  for +open: String
  {Q.restoreTab.pick(True{}, tabs, open) == open : String}

law quadro_miss_uses_last:
  for +tabs: List<&2, String>
  for open: String
  {Q.restoreTab.pick(False{}, tabs, open) == Q.restoreTab.last(tabs, "") : String}

law quadro_last_fallback:
  for +last: String
  {Q.restoreTab.last([], last) == last : String}

law quadro_restores_open:
  {Q.restoreTab(["a", "b", "c"], "b") == "b" : String}

law quadro_missing_uses_last:
  {Q.restoreTab(["a", "b", "c"], "d") == "c" : String}

law quadro_no_tabs:
  {Q.restoreTab([], "a") == "" : String}

law quadro_negative_step:
  for step: Nat
  for total: Nat
  {Q.clampStep(True{}, step, total) == 0n : Nat}

law quadro_step_in_range:
  {Q.clampStep(False{}, 2n, 4n) == 2n : Nat}

law quadro_caps_step:
  {Q.clampStep(False{}, 7n, 4n) == 3n : Nat}

law quadro_no_steps:
  {Q.clampStep(False{}, 7n, 0n) == 0n : Nat}

# Lei 2 de #225: revisão conserva só o que ainda vale no mesmo kit.
law quadro_revision_same_kit:
  {Q.revisePiece("roteiro", "roteiro", False{}, 2n, 4n, [Q.Entrada{"alvo", "23"}], ["alvo", "novo"]) == Q.Revisao{2n, [Q.Entrada{"alvo", "23"}]} : Q.QuadroRevision}

law quadro_revision_limits_state:
  {Q.revisePiece("roteiro", "roteiro", False{}, 7n, 3n, [Q.Entrada{"antigo", "2"}, Q.Entrada{"alvo", "23"}], ["alvo"]) == Q.Revisao{2n, [Q.Entrada{"alvo", "23"}]} : Q.QuadroRevision}

law quadro_revision_different_kit:
  for negative: Bool
  for step: Nat
  for total: Nat
  for inputs: List<&2, Q.QuadroInput>
  for names: List<&2, String>
  {Q.revisePiece("roteiro", "cena", negative, step, total, inputs, names) == Q.Revisao{0n, []} : Q.QuadroRevision}

# Lei 3 de #227: o chip pergunta sobre o passo exibido, nunca o seguinte.
law quadro_ask_painted_step:
  for painted: Nat
  for total: Nat
  {Q.askStep(painted, total) == Q.clampStep(False{}, painted, total) : Nat}

law quadro_ask_keeps_step:
  {Q.askStep(25n, 29n) == 25n : Nat}

law quadro_ask_last_step:
  {Q.askStep(28n, 29n) == 28n : Nat}

law quadro_ask_caps_stale_step:
  {Q.askStep(40n, 29n) == 28n : Nat}
