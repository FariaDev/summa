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
