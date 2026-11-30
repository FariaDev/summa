import Base

# Contador e ciclo da busca do PDF (o "Buscar neste PDF…" de cada leitor).
# O núcleo é puro: o app entrega as páginas com ocorrências, a ocorrência ativa
# e as decisões já resolvidas (Bool) e recebe o alvo do ciclo e o que o
# contador deve mostrar.
# A precisão da contagem (texto da página, via PDF.js) fica fora, no app.
# A lista de páginas é `&2` (o app pode reusá-la); helpers primeiro: Bend não
# tem referência para frente.

# Uma página com ocorrências: número (1-based) e quantas vezes o termo aparece.
# O app só põe na lista páginas com ocorrências, em ordem crescente.
type PageHits is Data:
  PageHits{page: Nat, count: Nat}

# O que o contador mostra: some sem ocorrências; com a página atual fora da
# lista, mostra o total; dentro, mostra a posição da primeira ocorrência da
# página atual (soma das anteriores + 1) sobre o total.
type FindCount is Data:
  Hidden{}
  All{total: Nat}
  Shown{index: Nat, total: Nat}

# A página de uma entrada.
def pageOf(h: PageHits) -> Nat:
  match h:
    case PageHits{page, count}:
      page

# As ocorrências de uma entrada.
def countOf(h: PageHits) -> Nat:
  match h:
    case PageHits{page, count}:
      count

# Primeira página da lista (alvo de termo novo); None para lista vazia.
def firstHit(pages: List<&2, PageHits>) -> Maybe<Nat>:
  match pages:
    case Nil{}:
      None{}
    case Con{h, t}:
      Some{pageOf(h)}

# Liga o "achado" na primeira vez que o critério passa; depois, mantém.
def setFound.bump(page: Nat, after: Bool) -> Maybe<Nat>:
  match after:
    case True{}:
      Some{page}
    case False{}:
      None{}

def setFound(found: Maybe<Nat>, page: Nat, after: Bool) -> Maybe<Nat>:
  match found:
    case Some{v}:
      Some{v}
    case None{}:
      setFound.bump(page, after)

# Varredura guiada por fatos: para cada página, o Bool `after` diz se ela passa
# do critério (é > a atual). `facts` anda lado a lado com `pages`.
def walkFound(pages: List<&2, PageHits>, facts: List<&2, Bool>, found: Maybe<Nat>) -> Maybe<Nat>:
  match pages facts:
    case Nil{} _:
      found
    case Con{h, t} Nil{}:
      found
    case Con{h, t} Con{f, fs}:
      walkFound(t, fs, setFound(found, pageOf(h), f))

# Fecha a varredura: sem achado, cai na primeira página; sem lista, None.
def finishWalk(found: Maybe<Nat>, first: Maybe<Nat>) -> Maybe<Nat>:
  match found:
    case Some{p}:
      Some{p}
    case None{}:
      first

# Alvo do ciclo a partir dos fatos: primeira página > atual, senão a primeira.
def nextHitFacts(+pages: List<&2, PageHits>, facts: List<&2, Bool>) -> Maybe<Nat>:
  finishWalk(walkFound(pages, facts, None{}), firstHit(pages))

# Fatos do ciclo: por página, `page > current`.
def afterFacts(pages: List<&2, PageHits>, +current: Nat) -> List<&2, Bool>:
  match pages:
    case Nil{}:
      Nil{}
    case Con{h, t}:
      match h:
        case PageHits{page, count}:
          Con{Nat.is_gt(page, current), afterFacts(t, current)}

# Alvo do ciclo: buscando o mesmo termo de novo (o app já decidiu isso).
def nextHit(+pages: List<&2, PageHits>, current: Nat) -> Maybe<Nat>:
  nextHitFacts(pages, afterFacts(pages, current))

# Soma das ocorrências (o total mostrado no contador).
def totalHits(pages: List<&2, PageHits>) -> Nat:
  match pages:
    case Nil{}:
      0n
    case Con{h, t}:
      match h:
        case PageHits{page, count}:
          Nat.add(count, totalHits(t))

# Estado do contador: ainda procurando (com as ocorrências anteriores) ou já
# achou a página atual (com o "antes" da primeira ocorrência dela).
type Scan is Data:
  Looking{before: Nat}
  Got{before: Nat}

# Um passo: achado manda; procurando, o fato `same` decide.
def scanStep.look(before: Nat, count: Nat, same: Bool) -> Scan:
  match same:
    case True{}:
      Got{before}
    case False{}:
      Looking{Nat.add(before, count)}

def scanStep(s: Scan, count: Nat, same: Bool) -> Scan:
  match s:
    case Got{before}:
      Got{before}
    case Looking{before}:
      scanStep.look(before, count, same)

# Fecha o contador: achou → índice (antes + 1) sobre o total; senão → total.
def finishScan(s: Scan, total: Nat) -> FindCount:
  match s:
    case Looking{before}:
      All{total}
    case Got{before}:
      Shown{Nat.add(before, 1n), total}

# Contador guiado por fatos: por página, o Bool `same` diz se ela é a atual.
def countFacts(pages: List<&2, PageHits>, facts: List<&2, Bool>, total: Nat, s: Scan) -> FindCount:
  match pages facts:
    case Nil{} _:
      finishScan(s, total)
    case Con{h, t} Nil{}:
      finishScan(s, total)
    case Con{h, t} Con{f, fs}:
      countFacts(t, fs, total, scanStep(s, countOf(h), f))

# Fatos do contador: por página, `page == current`.
def sameFacts(pages: List<&2, PageHits>, +current: Nat) -> List<&2, Bool>:
  match pages:
    case Nil{}:
      Nil{}
    case Con{h, t}:
      match h:
        case PageHits{page, count}:
          Con{Nat.is_eq(page, current), sameFacts(t, current)}

# Contador: sem páginas com ocorrências, some; senão, a posição da página
# atual sobre o total (ou só o total, se a página atual não tem ocorrências).
def findCount(+pages: List<&2, PageHits>, current: Nat) -> FindCount:
  match pages:
    case Nil{}:
      Hidden{}
    case Con{h, t}:
      countFacts(pages, sameFacts(pages, current), totalHits(pages), Looking{0n})

# ---------- ocorrência ativa (o passo do Enter) ----------
# O ciclo andava por página: três "integral" numa linha mostravam 1/3 e o Enter
# não saía da primeira (TASK-179). O app guarda a ocorrência ativa (`active`,
# 1-based sobre o total; 0 = nenhuma) e o núcleo decide para onde o passo vai.

# Uma ocorrência: a página e a posição dela na página (0-based, ordem do texto).
type FindOcc is Data:
  FindOcc{page: Nat, nth: Nat}

def occPick.here(page: Nat, i: Nat, here: Bool) -> Maybe<FindOcc>:
  match here:
    case True{}:
      Some{FindOcc{page, i}}
    case False{}:
      None{}

# Achado manda (como em `setFound`); procurando, `here` diz se i cabe na página.
def occPick(found: Maybe<FindOcc>, page: Nat, i: Nat, here: Bool) -> Maybe<FindOcc>:
  match found:
    case Some{o}:
      Some{o}
    case None{}:
      occPick.here(page, i, here)

# `i` é o índice 0-based ainda por andar; cada página desconta as suas.
def occWalk(pages: List<&2, PageHits>, +i: Nat, found: Maybe<FindOcc>) -> Maybe<FindOcc>:
  match pages:
    case Nil{}:
      found
    case Con{h, t}:
      match h:
        case PageHits{page, +count}:
          occWalk(t, Nat.sub(i, count), occPick(found, page, i, Nat.is_lt(i, count)))

# Onde está a ocorrência k (1-based); None para 0 ou além do total.
def occAt(pages: List<&2, PageHits>, k: Nat) -> Maybe<FindOcc>:
  match k:
    case 0n:
      None{}
    case 1n+i:
      occWalk(pages, i, None{})

# A ocorrência está na página atual?
def occOnPage(m: Maybe<FindOcc>, current: Nat) -> Bool:
  match m:
    case None{}:
      False{}
    case Some{o}:
      match o:
        case FindOcc{page, nth}:
          Nat.is_eq(page, current)

# Próxima no ciclo 1..total: depois da última, volta à primeira.
def stepNext.go(more: Bool, at: Nat) -> Nat:
  match more:
    case True{}:
      1n+at
    case False{}:
      1n

def stepNext(total: Nat, +at: Nat) -> Nat:
  stepNext.go(Nat.is_lt(at, total), at)

# Anterior no ciclo: antes da primeira, volta à última.
def stepPrev(total: Nat, at: Nat) -> Nat:
  match at:
    case 0n:
      total
    case 1n+p:
      match p:
        case 0n:
          total
        case 1n+q:
          1n+q

# Índice da primeira ocorrência de uma página (o do contador nela).
def firstOcc.of(c: FindCount) -> Nat:
  match c:
    case Hidden{}:
      1n
    case All{total}:
      1n
    case Shown{index, total}:
      index

def firstOcc(m: Maybe<Nat>, pages: List<&2, PageHits>) -> Nat:
  match m:
    case None{}:
      1n
    case Some{p}:
      firstOcc.of(findCount(pages, p))

# Entrando no ciclo por `start` (ainda não visitada): avançar fica nela;
# recuar vai à anterior.
def enterFrom(forward: Bool, total: Nat, start: Nat) -> Nat:
  match forward:
    case True{}:
      start
    case False{}:
      stepPrev(total, start)

# Saindo da ativa: a vizinha no ciclo.
def stepFrom(forward: Bool, total: Nat, at: Nat) -> Nat:
  match forward:
    case True{}:
      stepNext(total, at)
    case False{}:
      stepPrev(total, at)

# Com a ativa na página atual, o passo sai dela. Senão (o aluno rolou para
# outra página), entra pela primeira ocorrência da página atual ou da seguinte
# (`nextHit` de current-1 = primeira página ≥ current, voltando à primeira).
def stepTarget(onPage: Bool, forward: Bool, +pages: List<&2, PageHits>, current: Nat, active: Nat) -> Nat:
  match onPage:
    case True{}:
      stepFrom(forward, totalHits(pages), active)
    case False{}:
      enterFrom(forward, totalHits(pages), firstOcc(nextHit(pages, Nat.sub(current, 1n)), pages))

# Alvo da busca (ocorrência 1-based): termo novo entra pela primeira (pela
# última, recuando); o mesmo termo anda uma ocorrência.
def findTarget(cycle: Bool, forward: Bool, +pages: List<&2, PageHits>, +current: Nat, +active: Nat) -> Nat:
  match cycle:
    case True{}:
      stepTarget(occOnPage(occAt(pages, active), current), forward, pages, current, active)
    case False{}:
      enterFrom(forward, totalHits(pages), 1n)

def activeCount.pick(onPage: Bool, +pages: List<&2, PageHits>, current: Nat, active: Nat) -> FindCount:
  match onPage:
    case True{}:
      Shown{active, totalHits(pages)}
    case False{}:
      findCount(pages, current)

# Contador com a ativa: na página dela, a posição dela; fora, como `findCount`.
def activeCount(+pages: List<&2, PageHits>, +current: Nat, +active: Nat) -> FindCount:
  activeCount.pick(occOnPage(occAt(pages, active), current), pages, current, active)
