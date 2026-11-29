import Base

def restoreTab.has(tabs: List<&2, String>, +open: String) -> Bool:
  match tabs:
    case Nil{}:
      False{}
    case Con{head, tail}:
      Bool.or(String.eq(head, open), restoreTab.has(tail, open))

def restoreTab.last(tabs: List<&2, String>, last: String) -> String:
  match tabs:
    case Nil{}:
      last
    case Con{head, tail}:
      restoreTab.last(tail, head)

def restoreTab.pick(matched: Bool, tabs: List<&2, String>, open: String) -> String:
  match matched:
    case True{}:
      open
    case False{}:
      restoreTab.last(tabs, "")

def restoreTab(+tabs: List<&2, String>, +open: String) -> String:
  restoreTab.pick(restoreTab.has(tabs, open), tabs, open)

def clampStep(negative: Bool, step: Nat, total: Nat) -> Nat:
  match negative:
    case True{}:
      0n
    case False{}:
      Nat.min(step, Nat.sub(total, 1n))
