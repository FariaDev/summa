import Base
import ../laws/temposimulado.bend as Laws
import ../rodadasemdicas.bend as R
import ../temposimulado.bend as T

# ---------- contas ----------

def disc(b: Bool) -> Type:
  match b:
    case True{}:
      Empty
    case False{}:
      Unit

def absurdo(e: {False{} == True{} : Bool}) -> Empty:
  %e : {disc(_) : Type}
  Unit{}


def add_succ(a: Nat, +b: Nat) -> {Nat.add(a, 1n+b) == 1n+Nat.add(a, b) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+(+p):
      %Equal.sym(Nat, Nat.add(p, 1n+b), 1n+Nat.add(p, b), add_succ(p, b)) : {1n+_ == 1n+(1n+Nat.add(p, b)) : Nat}
      {==}

def sub_zero(a: Nat) -> {Nat.sub(a, 0n) == a : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      {==}

def add_sub(a: Nat, b: Nat, e: {Nat.is_le(a, b) == True{} : Bool}) -> {Nat.add(a, Nat.sub(b, a)) == b : Nat}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+bp:
      {==}
    case 1n+(+ap) 0n:
      Empty.absurd({Nat.add(1n+ap, Nat.sub(0n, 1n+ap)) == 0n : Nat}, absurdo(e))
    case 1n+(+ap) 1n+(+bp):
      %Equal.sym(Nat, Nat.add(ap, Nat.sub(bp, ap)), bp, add_sub(ap, bp, e)) : {1n+_ == 1n+bp : Nat}
      {==}

def terceiro(a: Bool, b: Bool, +c: Bool, e: {Bool.and(a, Bool.and(b, c)) == True{} : Bool}) -> {c == True{} : Bool}:
  match a b:
    case True{} True{}:
      e
    case True{} False{}:
      Empty.absurd({c == True{} : Bool}, absurdo(e))
    case False{} True{}:
      Empty.absurd({c == True{} : Bool}, absurdo(e))
    case False{} False{}:
      Empty.absurd({c == True{} : Bool}, absurdo(e))

def gasta_cabe(+total: Nat, +questao: Nat, +em: Nat, +desde: Nat, +resta: Nat, valeu: Bool, e: {T.vale(total, questao, em, desde, resta) == valeu : Bool}) -> {Nat.add(T.gasta(valeu, em, desde), Nat.sub(resta, T.gasta(valeu, em, desde))) == resta : Nat}:
  match valeu:
    case False{}:
      sub_zero(resta)
    case True{}:
      add_sub(Nat.sub(em, desde), resta, terceiro(Nat.is_le(questao, total), Nat.is_le(desde, em), Nat.is_le(Nat.sub(em, desde), resta), e))

# ---------- a linha cobre o relógio ----------

def tamanho_repete(n: Nat, +dono: Nat, +xs: List<&2, Nat>) -> {Laws.tamanho(Laws.repete(n, dono, xs)) == Nat.add(n, Laws.tamanho(xs)) : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+(+p):
      %tamanho_repete(p, dono, xs) : {1n+Laws.tamanho(Laws.repete(p, dono, xs)) == 1n+_ : Nat}
      {==}

def add_zero(a: Nat) -> {Nat.add(a, 0n) == a : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+(+p):
      %Equal.sym(Nat, Nat.add(p, 0n), p, add_zero(p)) : {1n+_ == 1n+p : Nat}
      {==}

def tamanho_passo(+dono: Nat, +resta: Nat, +dura: Nat, +xs: List<&2, Nat>, ih: {Laws.tamanho(xs) == Nat.sub(resta, dura) : Nat}, cabe: {Nat.add(dura, Nat.sub(resta, dura)) == resta : Nat}) -> {Laws.tamanho(Laws.repete(dura, dono, xs)) == resta : Nat}:
  %cabe : {Laws.tamanho(Laws.repete(dura, dono, xs)) == _ : Nat}
  %ih : {Laws.tamanho(Laws.repete(dura, dono, xs)) == Nat.add(dura, _) : Nat}
  tamanho_repete(dura, dono, xs)

def tamanho_linha(marcas: List<&2, T.Marca>, +total: Nat, +desde: Nat, +dono: Nat, +resta: Nat) -> {Laws.tamanho(Laws.instantes(T.linha(marcas, total, desde, dono, resta))) == resta : Nat}:
  match marcas:
    case Nil{}:
      Equal.trans(Nat, Laws.tamanho(Laws.repete(resta, dono, Nil{})), Nat.add(resta, 0n), resta, tamanho_repete(resta, dono, Nil{}), add_zero(resta))
    case Con{marca, +resto}:
      match marca:
        case T.Marca{+questao, +em}:
          tamanho_passo(dono, resta,
            T.gasta(T.vale(total, questao, em, desde, resta), em, desde),
            Laws.instantes(T.linha(resto, total,
              T.escolhe(T.vale(total, questao, em, desde, resta), em, desde),
              T.escolhe(T.vale(total, questao, em, desde, resta), questao, dono),
              Nat.sub(resta, T.gasta(T.vale(total, questao, em, desde, resta), em, desde)))),
            tamanho_linha(resto, total,
              T.escolhe(T.vale(total, questao, em, desde, resta), em, desde),
              T.escolhe(T.vale(total, questao, em, desde, resta), questao, dono),
              Nat.sub(resta, T.gasta(T.vale(total, questao, em, desde, resta), em, desde))),
            gasta_cabe(total, questao, em, desde, resta, T.vale(total, questao, em, desde, resta), {==}))

def tamanho_trechos(marcas: List<&2, T.Marca>, +total: Nat, +inicio: Nat, fim: Nat) -> {Laws.tamanho(Laws.instantes(T.trechos(marcas, total, inicio, fim))) == Nat.sub(fim, inicio) : Nat}:
  tamanho_linha(marcas, total, inicio, 0n, Nat.sub(fim, inicio))

def Laws.a_linha_cobre_o_relogio(marcas, total, inicio, fim):
  tamanho_trechos(marcas, total, inicio, fim)

# ---------- tempo e instantes ----------

def conta_zero(tem: Bool, +r: Nat) -> {r == Nat.add(T.escolhe(tem, 0n, 0n), r) : Nat}:
  match tem:
    case True{}:
      {==}
    case False{}:
      {==}

def conta_passo(tem: Bool, +n: Nat, +r: Nat) -> {Laws.soma(tem, Nat.add(T.escolhe(tem, n, 0n), r)) == Nat.add(T.escolhe(tem, 1n+n, 0n), r) : Nat}:
  match tem:
    case True{}:
      {==}
    case False{}:
      {==}

def conta_repete(+questao: Nat, n: Nat, +dono: Nat, +xs: List<&2, Nat>) -> {Laws.conta(questao, Laws.repete(n, dono, xs)) == Nat.add(T.escolhe(Nat.is_eq(questao, dono), n, 0n), Laws.conta(questao, xs)) : Nat}:
  match n:
    case 0n:
      conta_zero(Nat.is_eq(questao, dono), Laws.conta(questao, xs))
    case 1n+(+p):
      %Equal.sym(Nat, Laws.conta(questao, Laws.repete(p, dono, xs)), Nat.add(T.escolhe(Nat.is_eq(questao, dono), p, 0n), Laws.conta(questao, xs)), conta_repete(questao, p, dono, xs)) : {Laws.soma(Nat.is_eq(questao, dono), _) == Nat.add(T.escolhe(Nat.is_eq(questao, dono), 1n+p, 0n), Laws.conta(questao, xs)) : Nat}
      conta_passo(Nat.is_eq(questao, dono), p, Laws.conta(questao, xs))

def tempo_conta(+questao: Nat, trechos: List<&2, T.Trecho>) -> {T.tempo(questao, trechos) == Laws.conta(questao, Laws.instantes(trechos)) : Nat}:
  match trechos:
    case Nil{}:
      {==}
    case Con{trecho, +resto}:
      match trecho:
        case T.Trecho{+dono, +dura}:
          %Equal.sym(Nat, Laws.conta(questao, Laws.repete(dura, dono, Laws.instantes(resto))), Nat.add(T.escolhe(Nat.is_eq(questao, dono), dura, 0n), Laws.conta(questao, Laws.instantes(resto))), conta_repete(questao, dura, dono, Laws.instantes(resto))) : {Nat.add(T.escolhe(Nat.is_eq(questao, dono), dura, 0n), T.tempo(questao, resto)) == _ : Nat}
          %tempo_conta(questao, resto) : {Nat.add(T.escolhe(Nat.is_eq(questao, dono), dura, 0n), T.tempo(questao, resto)) == Nat.add(T.escolhe(Nat.is_eq(questao, dono), dura, 0n), _) : Nat}
          {==}

def Laws.tempo_sao_os_instantes_dela(questao, trechos):
  tempo_conta(questao, trechos)

# ---------- um dono por instante ----------

def and_falso(a: Bool) -> {Bool.and(a, False{}) == False{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      {==}

def um_dono(a: Nat, b: Nat, x: Nat) -> {Bool.and(Bool.not(Nat.is_eq(a, b)), Bool.and(Nat.is_eq(a, x), Nat.is_eq(b, x))) == False{} : Bool}:
  match a b x:
    case 0n 0n _:
      {==}
    case 0n 1n+bp 0n:
      {==}
    case 0n 1n+bp 1n+xp:
      {==}
    case 1n+ap 0n 0n:
      {==}
    case 1n+(+ap) 0n 1n+(+xp):
      and_falso(Nat.is_eq(ap, xp))
    case 1n+(+ap) 1n+(+bp) 0n:
      and_falso(Bool.not(Nat.is_eq(ap, bp)))
    case 1n+ap 1n+bp 1n+xp:
      um_dono(ap, bp, xp)

def um_so(+a: Nat, +b: Nat, xs: List<&2, Nat>, i: Nat) -> {Bool.and(Bool.not(Nat.is_eq(a, b)), Bool.and(Laws.contouEm(a, xs, i), Laws.contouEm(b, xs, i))) == False{} : Bool}:
  match xs i:
    case Nil{} _:
      and_falso(Bool.not(Nat.is_eq(a, b)))
    case Con{dono, _} 0n:
      um_dono(a, b, dono)
    case Con{_, resto} 1n+p:
      um_so(a, b, resto, p)

def Laws.instante_de_uma_questao_so(a, b, i, trechos):
  um_so(a, b, Laws.instantes(trechos), i)

# ---------- a soma ----------

def somaC(n: Nat, +xs: List<&2, Nat>) -> Nat:
  match n:
    case 0n:
      0n
    case 1n+(+p):
      Nat.add(Laws.conta(1n+p, xs), somaC(p, xs))

# O dono está entre 1 e `n`.
def dentro(dono: Nat, n: Nat) -> Bool:
  match dono:
    case 0n:
      False{}
    case 1n+p:
      Nat.is_le(1n+p, n)

def soma_vazia(n: Nat) -> {somaC(n, Nil{}) == 0n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      soma_vazia(p)

def zero_cabe(n: Nat, +r: Nat) -> {Laws.soma(Nat.is_le(0n, n), r) == 1n+r : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      {==}

# Subir `n` em um só acrescenta o dono `1+n`, que antes estava de fora.
def degrau(y: Nat, n: Nat, +r: Nat) -> {Laws.soma(Nat.is_eq(n, y), Laws.soma(Nat.is_le(1n+y, n), r)) == Laws.soma(Nat.is_le(y, n), r) : Nat}:
  match y n:
    case 0n 0n:
      {==}
    case 0n 1n+np:
      zero_cabe(np, r)
    case 1n+yp 0n:
      {==}
    case 1n+yp 1n+np:
      degrau(yp, np, r)

def degrau_dentro(dono: Nat, +n: Nat, +r: Nat) -> {Laws.soma(Nat.is_eq(1n+n, dono), Laws.soma(dentro(dono, n), r)) == Laws.soma(dentro(dono, 1n+n), r) : Nat}:
  match dono:
    case 0n:
      {==}
    case 1n+y:
      degrau(y, n, r)

def soma_add(e: Bool, d: Bool, +a: Nat, +b: Nat) -> {Nat.add(Laws.soma(e, a), Laws.soma(d, b)) == Laws.soma(e, Laws.soma(d, Nat.add(a, b))) : Nat}:
  match e d:
    case True{} True{}:
      %Equal.sym(Nat, Nat.add(a, 1n+b), 1n+Nat.add(a, b), add_succ(a, b)) : {1n+_ == 1n+(1n+Nat.add(a, b)) : Nat}
      {==}
    case True{} False{}:
      {==}
    case False{} True{}:
      add_succ(a, b)
    case False{} False{}:
      {==}

def soma_nada(dono: Nat) -> {0n == Laws.soma(dentro(dono, 0n), 0n) : Nat}:
  match dono:
    case 0n:
      {==}
    case 1n+p:
      {==}

def soma_con(n: Nat, +dono: Nat, +xs: List<&2, Nat>) -> {somaC(n, Con{dono, xs}) == Laws.soma(dentro(dono, n), somaC(n, xs)) : Nat}:
  match n:
    case 0n:
      soma_nada(dono)
    case 1n+(+p):
      %Equal.sym(Nat, somaC(p, Con{dono, xs}), Laws.soma(dentro(dono, p), somaC(p, xs)), soma_con(p, dono, xs)) : {Nat.add(Laws.soma(Nat.is_eq(1n+p, dono), Laws.conta(1n+p, xs)), _) == Laws.soma(dentro(dono, 1n+p), Nat.add(Laws.conta(1n+p, xs), somaC(p, xs))) : Nat}
      Equal.trans(Nat,
        Nat.add(Laws.soma(Nat.is_eq(1n+p, dono), Laws.conta(1n+p, xs)), Laws.soma(dentro(dono, p), somaC(p, xs))),
        Laws.soma(Nat.is_eq(1n+p, dono), Laws.soma(dentro(dono, p), Nat.add(Laws.conta(1n+p, xs), somaC(p, xs)))),
        Laws.soma(dentro(dono, 1n+p), Nat.add(Laws.conta(1n+p, xs), somaC(p, xs))),
        soma_add(Nat.is_eq(1n+p, dono), dentro(dono, p), Laws.conta(1n+p, xs), somaC(p, xs)),
        degrau_dentro(dono, p, Nat.add(Laws.conta(1n+p, xs), somaC(p, xs))))

def le_sobe(a: Nat, b: Nat, e: {Nat.is_le(a, b) == True{} : Bool}) -> {Nat.is_le(a, 1n+b) == True{} : Bool}:
  match a b:
    case 0n _:
      {==}
    case 1n+ap 0n:
      Empty.absurd({Nat.is_le(ap, 0n) == True{} : Bool}, absurdo(e))
    case 1n+ap 1n+bp:
      le_sobe(ap, bp, e)

def soma_le(tem: Bool, +a: Nat, +b: Nat, e: {Nat.is_le(a, b) == True{} : Bool}) -> {Nat.is_le(Laws.soma(tem, a), 1n+b) == True{} : Bool}:
  match tem:
    case True{}:
      e
    case False{}:
      le_sobe(a, b, e)

def soma_cabe(+n: Nat, xs: List<&2, Nat>) -> {Nat.is_le(somaC(n, xs), Laws.tamanho(xs)) == True{} : Bool}:
  match xs:
    case Nil{}:
      %Equal.sym(Nat, somaC(n, Nil{}), 0n, soma_vazia(n)) : {Nat.is_le(_, 0n) == True{} : Bool}
      {==}
    case Con{+dono, +resto}:
      %Equal.sym(Nat, somaC(n, Con{dono, resto}), Laws.soma(dentro(dono, n), somaC(n, resto)), soma_con(n, dono, resto)) : {Nat.is_le(_, 1n+Laws.tamanho(resto)) == True{} : Bool}
      soma_le(dentro(dono, n), somaC(n, resto), Laws.tamanho(resto), soma_cabe(n, resto))

def soma_instantes(n: Nat, +trechos: List<&2, T.Trecho>) -> {Laws.somaDosTempos(n, trechos) == somaC(n, Laws.instantes(trechos)) : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+(+p):
      %tempo_conta(1n+p, trechos) : {Nat.add(T.tempo(1n+p, trechos), Laws.somaDosTempos(p, trechos)) == Nat.add(_, somaC(p, Laws.instantes(trechos))) : Nat}
      %soma_instantes(p, trechos) : {Nat.add(T.tempo(1n+p, trechos), Laws.somaDosTempos(p, trechos)) == Nat.add(T.tempo(1n+p, trechos), _) : Nat}
      {==}

def soma_total(+n: Nat, +trechos: List<&2, T.Trecho>, +resta: Nat, e: {Laws.tamanho(Laws.instantes(trechos)) == resta : Nat}) -> {Nat.is_le(Laws.somaDosTempos(n, trechos), resta) == True{} : Bool}:
  %e : {Nat.is_le(Laws.somaDosTempos(n, trechos), _) == True{} : Bool}
  %Equal.sym(Nat, Laws.somaDosTempos(n, trechos), somaC(n, Laws.instantes(trechos)), soma_instantes(n, trechos)) : {Nat.is_le(_, Laws.tamanho(Laws.instantes(trechos))) == True{} : Bool}
  soma_cabe(n, Laws.instantes(trechos))

def soma_trechos(+n: Nat, +marcas: List<&2, T.Marca>, +total: Nat, +inicio: Nat, +fim: Nat) -> {Nat.is_le(Laws.somaDosTempos(n, T.trechos(marcas, total, inicio, fim)), Nat.sub(fim, inicio)) == True{} : Bool}:
  soma_total(n, T.trechos(marcas, total, inicio, fim), Nat.sub(fim, inicio), tamanho_trechos(marcas, total, inicio, fim))

def Laws.soma_nao_passa_do_total(n, marcas, total, inicio, fim):
  soma_trechos(n, marcas, total, inicio, fim)

# ---------- depois de entregue ----------

def toques_entregue(toques: List<&2, Laws.Toque>, +marcas: List<&2, T.Marca>, +total: Nat, +inicio: Nat) -> {Laws.depoisDosToques(R.Rodada.Entregue{}, toques, marcas, total, inicio) == marcas : List<&2, T.Marca>}:
  match toques:
    case Nil{}:
      {==}
    case Con{toque, resto}:
      match toque:
        case Laws.Toque{_, _}:
          toques_entregue(resto, marcas, total, inicio)

def tempo_entregue(+questao: Nat, +marcas: List<&2, T.Marca>, +toques: List<&2, Laws.Toque>, +total: Nat, +inicio: Nat, +entrega: Nat) -> {T.tempo(questao, T.trechos(Laws.depoisDosToques(R.Rodada.Entregue{}, toques, marcas, total, inicio), total, inicio, entrega)) == T.tempo(questao, T.trechos(marcas, total, inicio, entrega)) : Nat}:
  %Equal.sym(List<&2, T.Marca>, Laws.depoisDosToques(R.Rodada.Entregue{}, toques, marcas, total, inicio), marcas, toques_entregue(toques, marcas, total, inicio)) : {T.tempo(questao, T.trechos(_, total, inicio, entrega)) == T.tempo(questao, T.trechos(marcas, total, inicio, entrega)) : Nat}
  {==}

def Laws.depois_de_entregue_nada_muda(questao, marcas, toques, total, inicio, entrega, agora):
  tempo_entregue(questao, marcas, toques, total, inicio, entrega)

def toques_abandonada(toques: List<&2, Laws.Toque>, +marcas: List<&2, T.Marca>, +total: Nat, +inicio: Nat) -> {Laws.depoisDosToques(R.Rodada.Abandonada{}, toques, marcas, total, inicio) == marcas : List<&2, T.Marca>}:
  match toques:
    case Nil{}:
      {==}
    case Con{toque, resto}:
      match toque:
        case Laws.Toque{_, _}:
          toques_abandonada(resto, marcas, total, inicio)

def Laws.abandonada_nao_marca(marcas, toques, total, inicio):
  toques_abandonada(toques, marcas, total, inicio)
