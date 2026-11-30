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

type QuadroInput is Data:
  Entrada{name: String, value: String}

type QuadroRevision is Data:
  Revisao{step: Nat, inputs: List<&2, QuadroInput>}

def revisePiece.keep(found: Bool, input: QuadroInput, tail: List<&2, QuadroInput>) -> List<&2, QuadroInput>:
  match found:
    case True{}:
      Con{input, tail}
    case False{}:
      tail

def revisePiece.inputs(inputs: List<&2, QuadroInput>, +names: List<&2, String>) -> List<&2, QuadroInput>:
  match inputs:
    case Nil{}:
      Nil{}
    case Con{head, tail}:
      match head:
        case Entrada{+name, value}:
          revisePiece.keep(restoreTab.has(names, name), Entrada{name, value}, revisePiece.inputs(tail, names))

def revisePiece.byKit(same: Bool, negative: Bool, step: Nat, total: Nat, inputs: List<&2, QuadroInput>, names: List<&2, String>) -> QuadroRevision:
  match same:
    case True{}:
      Revisao{clampStep(negative, step, total), revisePiece.inputs(inputs, names)}
    case False{}:
      Revisao{0n, Nil{}}

def revisePiece(oldKit: String, newKit: String, negative: Bool, step: Nat, total: Nat, inputs: List<&2, QuadroInput>, names: List<&2, String>) -> QuadroRevision:
  revisePiece.byKit(String.eq(oldKit, newKit), negative, step, total, inputs, names)

# Lei 3 de #227: o passo do "Perguntar aqui" é o passo pintado quando o botão
# foi apertado, limitado à gravação; nunca o seguinte.
def askStep(painted: Nat, total: Nat) -> Nat:
  clampStep(False{}, painted, total)
