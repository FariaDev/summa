import Base
import ../contaconferida.bend as C

# Um valor em que as contas diferem basta: nenhuma quantidade de acertos o apaga.
law um_diferente_nao_bate:
  for letra: Bool
  for iguais: Nat
  for duvidas: Nat
  {C.decidir(True{}, letra, iguais, duvidas) == C.Conta.NaoBate{} : C.Desfecho}

# Faltou ponto, a resposta é "não deu para checar", nunca "bate".
law pouco_ponto_nao_bate:
  for letra: Bool
  for iguais: Nat
  for duvidas: Nat
  for h: {Nat.is_ge(iguais, C.minimo(letra)) == False{} : Bool}
  {C.decidir(False{}, letra, iguais, duvidas) == C.Conta.NaoDeu{} : C.Desfecho}

law sem_ponto_nao_bate:
  for letra: Bool
  for duvidas: Nat
  {C.decidir(False{}, letra, 0n, duvidas) == C.Conta.NaoDeu{} : C.Desfecho}

# Mais valores duvidosos que iguais: a medida não sustenta um "bate".
law medida_instavel_nao_bate:
  for letra: Bool
  for iguais: Nat
  for duvidas: Nat
  for h: {Nat.is_gt(duvidas, iguais) == True{} : Bool}
  {C.decidir(False{}, letra, iguais, duvidas) == C.Conta.NaoDeu{} : C.Desfecho}

# E a conta certa e bem medida passa: recusar tudo não vale.
law ponto_bastante_bate:
  for letra: Bool
  for iguais: Nat
  for duvidas: Nat
  for h: {Nat.is_ge(iguais, C.minimo(letra)) == True{} : Bool}
  for g: {Nat.is_gt(duvidas, iguais) == False{} : Bool}
  {C.decidir(False{}, letra, iguais, duvidas) == C.Conta.Bate{} : C.Desfecho}
