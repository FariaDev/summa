import Base
import ../closedtabs.bend as C

# ---------------------------------------------------------------------------
# Contrato das abas fechadas. Prefixo `closed_`.
#
# O que o enunciado NÃO prova: que o host guardou a página de cada uma, nem que
# o arquivo existe (mundo).
# ---------------------------------------------------------------------------

def first(stack: List<&2, C.Closed>) -> String:
  match stack:
    case Nil{}:
      ""
    case Con{h, t}:
      C.idOf(h)

def size(stack: List<&2, C.Closed>) -> Nat:
  List.length(&2, C.Closed, stack)

def two() -> List<&2, C.Closed>:
  [C.Closed{"b", 1n}, C.Closed{"a", 0n}]

def eleven() -> List<&2, C.Closed>:
  C.remember(C.remember(C.remember(C.remember(C.remember(C.remember(C.remember(C.remember(C.remember(C.remember(C.remember(Nil{},
    C.Closed{"1", 0n}), C.Closed{"2", 0n}), C.Closed{"3", 0n}), C.Closed{"4", 0n}), C.Closed{"5", 0n}), C.Closed{"6", 0n}),
    C.Closed{"7", 0n}), C.Closed{"8", 0n}), C.Closed{"9", 0n}), C.Closed{"10", 0n}), C.Closed{"11", 0n})

law closed_last_in_first_out:
  for stack: List<&2, C.Closed>
  for tab: C.Closed
  {first(C.remember(stack, tab)) == C.idOf(tab) : String}

law closed_same_tab_takes_one_slot:
  {size(C.remember(two(), C.Closed{"a", 3n})) == 2n : Nat}

law closed_keeps_ten:
  {size(eleven()) == 10n : Nat}

law closed_oldest_leaves:
  {size(C.forget(eleven(), "1")) == 10n : Nat}

law closed_second_oldest_stays:
  {size(C.forget(eleven(), "2")) == 9n : Nat}

law closed_forget_goes_to_previous:
  {first(C.forget(two(), "b")) == "a" : String}

law closed_open_tab_is_not_reopened:
  {first(C.reopenable(["b"], two())) == "a" : String}

law closed_nothing_left:
  {size(C.reopenable(["a", "b"], two())) == 0n : Nat}

law closed_back_to_its_place:
  {C.slot(1n, 3n) == 1n : Nat}

law closed_never_past_the_end:
  {C.slot(7n, 3n) == 3n : Nat}
