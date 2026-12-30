import Base
import ../rodadasemdicas.bend as R
import ../temposimulado.bend as T

# A linha do tempo instante a instante: o dono de cada um. É a régua das leis; o
# app só soma os trechos.
def repete(dura: Nat, +dono: Nat, resto: List<&2, Nat>) -> List<&2, Nat>:
  match dura:
    case 0n:
      resto
    case 1n+p:
      Con{dono, repete(p, dono, resto)}

def instantes(trechos: List<&2, T.Trecho>) -> List<&2, Nat>:
  match trechos:
    case Nil{}:
      Nil{}
    case Con{trecho, resto}:
      match trecho:
        case T.Trecho{dono, dura}:
          repete(dura, dono, instantes(resto))

def tamanho(xs: List<&2, Nat>) -> Nat:
  match xs:
    case Nil{}:
      0n
    case Con{_, resto}:
      1n+tamanho(resto)

def soma(tem: Bool, resto: Nat) -> Nat:
  match tem:
    case True{}:
      1n+resto
    case False{}:
      resto

# Quantos instantes contaram para a questão.
def conta(+questao: Nat, xs: List<&2, Nat>) -> Nat:
  match xs:
    case Nil{}:
      0n
    case Con{dono, resto}:
      soma(Nat.is_eq(questao, dono), conta(questao, resto))

# Se o instante `i` contou para a questão.
def contouEm(questao: Nat, xs: List<&2, Nat>, i: Nat) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case Con{dono, resto}:
      match i:
        case 0n:
          Nat.is_eq(questao, dono)
        case 1n+p:
          contouEm(questao, resto, p)

# Os tempos das questões 1 até `n`, somados.
def somaDosTempos(n: Nat, +trechos: List<&2, T.Trecho>) -> Nat:
  match n:
    case 0n:
      0n
    case 1n+(+p):
      Nat.add(T.tempo(1n+p, trechos), somaDosTempos(p, trechos))

type Toque is Data:
  Toque{questao: Nat, em: Nat}

def depoisDosToques(+rodada: R.Rodada, toques: List<&2, Toque>, marcas: List<&2, T.Marca>, +total: Nat, +inicio: Nat) -> List<&2, T.Marca>:
  match toques:
    case Nil{}:
      marcas
    case Con{toque, resto}:
      match toque:
        case Toque{questao, em}:
          depoisDosToques(rodada, resto, T.tocar(rodada, marcas, total, inicio, questao, em), total, inicio)

# A linha tem exatamente os instantes do relógio, com qualquer marca, estragada
# ou não: nada se perde nem se inventa.
law a_linha_cobre_o_relogio:
  for marcas: List<&2, T.Marca>
  for total: Nat
  for inicio: Nat
  for fim: Nat
  {tamanho(instantes(T.trechos(marcas, total, inicio, fim))) == Nat.sub(fim, inicio) : Nat}

# O tempo de uma questão é o número de instantes que contaram para ela.
law tempo_sao_os_instantes_dela:
  for questao: Nat
  for trechos: List<&2, T.Trecho>
  {T.tempo(questao, trechos) == conta(questao, instantes(trechos)) : Nat}

# Um mesmo instante nunca conta para duas questões.
law instante_de_uma_questao_so:
  for a: Nat
  for b: Nat
  for i: Nat
  for trechos: List<&2, T.Trecho>
  {Bool.and(Bool.not(Nat.is_eq(a, b)), Bool.and(contouEm(a, instantes(trechos), i), contouEm(b, instantes(trechos), i))) == False{} : Bool}

# Os tempos somados, de quantas questões forem, nunca passam do tempo total.
law soma_nao_passa_do_total:
  for n: Nat
  for marcas: List<&2, T.Marca>
  for total: Nat
  for inicio: Nat
  for fim: Nat
  {Nat.is_le(somaDosTempos(n, T.trechos(marcas, total, inicio, fim)), Nat.sub(fim, inicio)) == True{} : Bool}

# Entregue, nenhum toque e nenhuma espera muda o tempo de questão nenhuma.
law depois_de_entregue_nada_muda:
  for questao: Nat
  for marcas: List<&2, T.Marca>
  for toques: List<&2, Toque>
  for total: Nat
  for inicio: Nat
  for entrega: Nat
  for agora: Nat
  {T.tempo(questao, T.trechos(depoisDosToques(R.Rodada.Entregue{}, toques, marcas, total, inicio), total, inicio, T.ate(R.Rodada.Entregue{}, entrega, agora)))
    == T.tempo(questao, T.trechos(marcas, total, inicio, entrega)) : Nat}

law abandonada_nao_marca:
  for marcas: List<&2, T.Marca>
  for toques: List<&2, Toque>
  for total: Nat
  for inicio: Nat
  {depoisDosToques(R.Rodada.Abandonada{}, toques, marcas, total, inicio) == marcas : List<&2, T.Marca>}
