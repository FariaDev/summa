import Base
import ../laws/treino.bend as Laws
import ../treino.bend as T
import ../reviewschedule.bend as R

def Laws.nota_nao_muda_nada(hoje, registro, errou):
  {==}

def Laws.treino_inteiro_nao_muda_nada(hoje, notas, registro):
  match notas:
    case Nil{}:
      {==}
    case Con{errou, resto}:
      Laws.treino_inteiro_nao_muda_nada(hoje, resto, registro)

def Laws.nota_nao_grava(errou):
  {==}

def Laws.rever_amanha_so_muda_a_data(hoje, interval, reps, lapses, due, historico):
  {==}

def le_refl(a: Nat) -> {Nat.is_le(a, a) == True{} : Bool}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      le_refl(p)

def min_le_b(a: Nat, b: Nat) -> {Nat.is_le(Nat.min(a, b), b) == True{} : Bool}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+bp:
      {==}
    case 1n+ap 0n:
      {==}
    case 1n+ap 1n+bp:
      min_le_b(ap, bp)

def min_le_a(a: Nat, b: Nat) -> {Nat.is_le(Nat.min(a, b), a) == True{} : Bool}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+bp:
      {==}
    case 1n+ap 0n:
      {==}
    case 1n+ap 1n+bp:
      min_le_a(ap, bp)

def Laws.rever_amanha_nunca_adia(hoje, due):
  min_le_b(1n+hoje, due)

def Laws.rever_amanha_nao_passa_de_amanha(hoje, due):
  min_le_a(1n+hoje, due)

def soma_troca(a: Bool, b: Bool, +n: Nat) -> {Laws.soma(a, Laws.soma(b, n)) == Laws.soma(b, Laws.soma(a, n)) : Nat}:
  match a b:
    case True{} True{}:
      {==}
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def insere_passo_conta(
  +id: String, +item: T.Item, +h: T.Item, +t: List<&2, T.Item>, +resto: List<&2, T.Item>, passa: Bool,
  +ih: {Laws.contaItens(id, resto) == Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, t)) : Nat}
) -> {Laws.contaItens(id, T.insere.passo(item, h, t, resto, passa)) == Laws.soma(String.eq(id, T.itemId(item)), Laws.soma(String.eq(id, T.itemId(h)), Laws.contaItens(id, t))) : Nat}:
  match passa:
    case False{}:
      {==}
    case True{}:
      %Equal.sym(Nat, Laws.contaItens(id, resto), Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, t)), ih) : {Laws.soma(String.eq(id, T.itemId(h)), _) == Laws.soma(String.eq(id, T.itemId(item)), Laws.soma(String.eq(id, T.itemId(h)), Laws.contaItens(id, t))) : Nat}
      soma_troca(String.eq(id, T.itemId(h)), String.eq(id, T.itemId(item)), Laws.contaItens(id, t))

def insere_conta(+id: String, +item: T.Item, itens: List<&2, T.Item>) -> {Laws.contaItens(id, T.insere(item, itens)) == Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, itens)) : Nat}:
  match itens:
    case Nil{}:
      {==}
    case Con{+h, +t}:
      insere_passo_conta(id, item, h, t, T.insere(item, t), T.maisFragil(h, item), insere_conta(id, item, t))

def ordenar_conta(+id: String, itens: List<&2, T.Item>) -> {Laws.contaItens(id, T.ordenar(itens)) == Laws.contaItens(id, itens) : Nat}:
  match itens:
    case Nil{}:
      {==}
    case Con{+item, +resto}:
      %Equal.sym(Nat, Laws.contaItens(id, T.insere(item, T.ordenar(resto))), Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, T.ordenar(resto))), insere_conta(id, item, T.ordenar(resto))) : {_ == Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, resto)) : Nat}
      %Equal.sym(Nat, Laws.contaItens(id, T.ordenar(resto)), Laws.contaItens(id, resto), ordenar_conta(id, resto)) : {Laws.soma(String.eq(id, T.itemId(item)), _) == Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, resto)) : Nat}
      {==}

def vezes_conta(+id: String, itens: List<&2, T.Item>) -> {Laws.contaVezes(id, T.vezes(itens)) == Laws.contaItens(id, itens) : Nat}:
  match itens:
    case Nil{}:
      {==}
    case Con{+item, +resto}:
      %Equal.sym(Nat, Laws.contaVezes(id, T.vezes(resto)), Laws.contaItens(id, resto), vezes_conta(id, resto)) : {Laws.soma(String.eq(id, T.itemId(item)), _) == Laws.soma(String.eq(id, T.itemId(item)), Laws.contaItens(id, resto)) : Nat}
      {==}

def fila_conta(+id: String, +itens: List<&2, T.Item>) -> {Laws.contaVezes(id, T.vezes(T.ordenar(itens))) == Laws.contaItens(id, itens) : Nat}:
  %Equal.sym(Nat, Laws.contaVezes(id, T.vezes(T.ordenar(itens))), Laws.contaItens(id, T.ordenar(itens)), vezes_conta(id, T.ordenar(itens))) : {_ == Laws.contaItens(id, itens) : Nat}
  ordenar_conta(id, itens)

def Laws.tudo_entra_uma_vez(id, itens):
  fila_conta(id, itens)

def errados_passo(+id: String, +item: T.Item, +resto: List<&2, T.Item>, fica: Bool) -> {Laws.contaItens(id, T.soErrados.passo(item, resto, fica)) == Laws.soma(Bool.and(fica, String.eq(id, T.itemId(item))), Laws.contaItens(id, resto)) : Nat}:
  match fica:
    case True{}:
      {==}
    case False{}:
      {==}

def errados_conta(+id: String, itens: List<&2, T.Item>) -> {Laws.contaItens(id, T.soErrados(itens)) == Laws.contaErrados(id, itens) : Nat}:
  match itens:
    case Nil{}:
      {==}
    case Con{+item, +resto}:
      %errados_conta(id, resto) : {Laws.contaItens(id, T.soErrados.passo(item, T.soErrados(resto), T.jaErrou(item))) == Laws.soma(Bool.and(T.jaErrou(item), String.eq(id, T.itemId(item))), _) : Nat}
      errados_passo(id, item, T.soErrados(resto), T.jaErrou(item))

def fila_errados(+id: String, +itens: List<&2, T.Item>) -> {Laws.contaVezes(id, T.vezes(T.ordenar(T.soErrados(itens)))) == Laws.contaErrados(id, itens) : Nat}:
  %errados_conta(id, itens) : {Laws.contaVezes(id, T.vezes(T.ordenar(T.soErrados(itens)))) == _ : Nat}
  fila_conta(id, T.soErrados(itens))

def Laws.so_os_errados_entram(id, itens):
  fila_errados(id, itens)

def Laws.errado_volta_no_fim(id, resto, acertos, erros):
  {==}

def Laws.volta_uma_vez_so(id, resto, acertos, erros, errou):
  {==}
