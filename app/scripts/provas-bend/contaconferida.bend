import Base

# O que o conferidor de contas do tutor pode dizer. Ele testa em valores, não
# demonstra: "bate" exige valores bastantes, medidos sem dúvida e nenhum
# diferente. Se errar aqui, o aluno ouve "está certo" para conta errada.
# Ler a escrita e fazer as contas é do host (`conferir-conta.mjs`).

type Desfecho is Data:
  Conta.Bate{}
  Conta.NaoBate{}
  Conta.NaoDeu{}

# Conta só de números tem um valor a comparar; com letra, um punhado pode
# coincidir por acaso.
def minimo(temLetra: Bool) -> Nat:
  match temLetra:
    case True{}:
      10n
    case False{}:
      1n

def decidir.medida(bastam: Bool, instavel: Bool) -> Desfecho:
  match bastam instavel:
    case True{} False{}:
      Conta.Bate{}
    case _ _:
      Conta.NaoDeu{}

def decidir(diferente: Bool, temLetra: Bool, +iguais: Nat, duvidas: Nat) -> Desfecho:
  match diferente:
    case True{}:
      Conta.NaoBate{}
    case False{}:
      decidir.medida(Nat.is_ge(iguais, minimo(temLetra)), Nat.is_gt(duvidas, iguais))
