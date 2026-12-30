import Base
import ../laws/contaconferida.bend as Laws
import ../contaconferida.bend as C

def Laws.um_diferente_nao_bate(letra, iguais, duvidas):
  {==}

def Laws.pouco_ponto_nao_bate(letra, iguais, duvidas, h):
  %Equal.sym(Bool, Nat.is_ge(iguais, C.minimo(letra)), False{}, h) : {C.decidir.medida(_, Nat.is_gt(duvidas, iguais)) == C.Conta.NaoDeu{} : C.Desfecho}
  {==}

def Laws.sem_ponto_nao_bate(letra, duvidas):
  match letra:
    case True{}:
      {==}
    case False{}:
      {==}

def instavel_nao_bate(bastam: Bool) -> {C.decidir.medida(bastam, True{}) == C.Conta.NaoDeu{} : C.Desfecho}:
  match bastam:
    case True{}:
      {==}
    case False{}:
      {==}

def Laws.medida_instavel_nao_bate(letra, iguais, duvidas, h):
  %Equal.sym(Bool, Nat.is_gt(duvidas, iguais), True{}, h) : {C.decidir.medida(Nat.is_ge(iguais, C.minimo(letra)), _) == C.Conta.NaoDeu{} : C.Desfecho}
  instavel_nao_bate(Nat.is_ge(iguais, C.minimo(letra)))

def Laws.ponto_bastante_bate(letra, iguais, duvidas, h, g):
  %Equal.sym(Bool, Nat.is_ge(iguais, C.minimo(letra)), True{}, h) : {C.decidir.medida(_, Nat.is_gt(duvidas, iguais)) == C.Conta.Bate{} : C.Desfecho}
  %Equal.sym(Bool, Nat.is_gt(duvidas, iguais), False{}, g) : {C.decidir.medida(True{}, _) == C.Conta.Bate{} : C.Desfecho}
  {==}
