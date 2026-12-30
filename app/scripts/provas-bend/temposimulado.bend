import Base
import ./rodadasemdicas.bend as R

# O tempo por questão do simulado.
#
# O app não vê em que questão a pessoa está: ela toca no número. Cada toque vira
# uma marca com a hora, e os tempos saem das marcas. A linha do tempo vai do
# começo do simulado até agora (ou até a entrega) partida em trechos de um dono
# só; por isso a soma nunca contradiz o relógio.
# As questões contam de 1; o dono 0 é "nenhuma".

type Marca is Data:
  Marca{questao: Nat, em: Nat}

type Trecho is Data:
  Trecho{dono: Nat, dura: Nat}

def escolhe(sim: Bool, a: Nat, b: Nat) -> Nat:
  match sim:
    case True{}:
      a
    case False{}:
      b

# Marca estragada não vale: questão fora do simulado, hora antes da marca
# anterior ou depois do fim.
def vale(total: Nat, questao: Nat, +em: Nat, +desde: Nat, resta: Nat) -> Bool:
  Bool.and(Nat.is_le(questao, total), Bool.and(Nat.is_le(desde, em), Nat.is_le(Nat.sub(em, desde), resta)))

def gasta(valeu: Bool, em: Nat, desde: Nat) -> Nat:
  escolhe(valeu, Nat.sub(em, desde), 0n)

# A marca que não vale abre um trecho vazio do mesmo dono: é como se não existisse.
def linha(marcas: List<&2, Marca>, +total: Nat, +desde: Nat, +dono: Nat, +resta: Nat) -> List<&2, Trecho>:
  match marcas:
    case Nil{}:
      Con{Trecho{dono, resta}, Nil{}}
    case Con{marca, resto}:
      match marca:
        case Marca{+questao, +em}:
          Con{Trecho{dono, gasta(vale(total, questao, em, desde, resta), em, desde)},
            linha(resto, total,
              escolhe(vale(total, questao, em, desde, resta), em, desde),
              escolhe(vale(total, questao, em, desde, resta), questao, dono),
              Nat.sub(resta, gasta(vale(total, questao, em, desde, resta), em, desde)))}

def trechos(marcas: List<&2, Marca>, total: Nat, +inicio: Nat, fim: Nat) -> List<&2, Trecho>:
  linha(marcas, total, inicio, 0n, Nat.sub(fim, inicio))

def tempo(+questao: Nat, linhaDoTempo: List<&2, Trecho>) -> Nat:
  match linhaDoTempo:
    case Nil{}:
      0n
    case Con{trecho, resto}:
      match trecho:
        case Trecho{dono, dura}:
          Nat.add(escolhe(Nat.is_eq(questao, dono), dura, 0n), tempo(questao, resto))

def atual.de(linhaDoTempo: List<&2, Trecho>, dono: Nat) -> Nat:
  match linhaDoTempo:
    case Nil{}:
      dono
    case Con{trecho, resto}:
      match trecho:
        case Trecho{outro, _}:
          atual.de(resto, outro)

# A questão que está contando no fim da linha; 0 é nenhuma.
def atual(linhaDoTempo: List<&2, Trecho>) -> Nat:
  atual.de(linhaDoTempo, 0n)

# Entregar fecha a conta na hora da entrega.
def ate(rodada: R.Rodada, entrega: Nat, agora: Nat) -> Nat:
  match rodada:
    case R.Rodada.Tentando{}:
      agora
    case R.Rodada.Entregue{}:
      entrega
    case R.Rodada.Abandonada{}:
      entrega

def limpas.passo(marca: Marca, resto: List<&2, Marca>, valeu: Bool) -> List<&2, Marca>:
  match valeu:
    case True{}:
      Con{marca, resto}
    case False{}:
      resto

# Só as marcas que valem agora. Sem isto, um relógio do sistema atrasado depois
# de uma marca deixaria a marca antiga calar os toques seguintes.
def limpas(marcas: List<&2, Marca>, +total: Nat, +desde: Nat, +resta: Nat, novas: List<&2, Marca>) -> List<&2, Marca>:
  match marcas:
    case Nil{}:
      novas
    case Con{marca, resto}:
      match marca:
        case Marca{+questao, +em}:
          limpas.passo(Marca{questao, em},
            limpas(resto, total,
              escolhe(vale(total, questao, em, desde, resta), em, desde),
              Nat.sub(resta, gasta(vale(total, questao, em, desde, resta), em, desde)), novas),
            vale(total, questao, em, desde, resta))

# Tocar na questão que está contando para; em outra, troca.
def alterna(+questao: Nat, contando: Nat) -> Nat:
  escolhe(Nat.is_eq(questao, contando), 0n, questao)

def tocar(rodada: R.Rodada, +marcas: List<&2, Marca>, +total: Nat, +inicio: Nat, questao: Nat, +agora: Nat) -> List<&2, Marca>:
  match rodada:
    case R.Rodada.Tentando{}:
      limpas(marcas, total, inicio, Nat.sub(agora, inicio),
        Con{Marca{alterna(questao, atual(trechos(marcas, total, inicio, agora))), agora}, Nil{}})
    case R.Rodada.Entregue{}:
      marcas
    case R.Rodada.Abandonada{}:
      marcas
