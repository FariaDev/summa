import Base
import ../pdfpageview.bend as G

# ---------------------------------------------------------------------------
# Domínio do leitor de PDF (ADR 0003, #720): rotação, numeração impressa e
# segmentos de destaque como dado — o que custaria algo ao aluno se
# quebrasse. Markup (elemento, classe, role, tabindex, aria-label, texto,
# ordem de nós) não tem lei: está no aplicador JS, pinado por teste de DOM.
# Prefixo `pdfpage_`.
# ---------------------------------------------------------------------------

# ---------- rotação (ciclo de 90°) ----------

law pdfpage_rotation_step:
  {G.rotationStep() == 90n : Nat}

law pdfpage_rotation_next_0:
  {G.rotationNext(0n) == 90n : Nat}

law pdfpage_rotation_next_90:
  {G.rotationNext(90n) == 180n : Nat}

law pdfpage_rotation_next_180:
  {G.rotationNext(180n) == 270n : Nat}

law pdfpage_rotation_next_270:
  {G.rotationNext(270n) == 0n : Nat}

law pdfpage_rotation_valid_0:
  {G.rotationValid(0n) == True{} : Bool}

law pdfpage_rotation_valid_90:
  {G.rotationValid(90n) == True{} : Bool}

law pdfpage_rotation_valid_180:
  {G.rotationValid(180n) == True{} : Bool}

law pdfpage_rotation_valid_270:
  {G.rotationValid(270n) == True{} : Bool}

law pdfpage_rotation_valid_45:
  {G.rotationValid(45n) == False{} : Bool}

law pdfpage_rotation_valid_360:
  {G.rotationValid(360n) == False{} : Bool}

law pdfpage_rotation_normalize_valid:
  {G.rotationNormalize(270n) == 270n : Nat}

law pdfpage_rotation_normalize_invalid:
  {G.rotationNormalize(45n) == 0n : Nat}

# ---------- numeração impressa (rótulos do PDF e ajuste pessoal) ----------
# O vocabulário auxiliar fala do núcleo, não vai para o app.

def labels1(a: String) -> List<&2, String>:
  Con{a, Nil{}}

def labels2(a: String, b: String) -> List<&2, String>:
  Con{a, Con{b, Nil{}}}

def labels3(a: String, b: String, c: String) -> List<&2, String>:
  Con{a, Con{b, Con{c, Nil{}}}}

# ---------- rótulo impresso da página física ----------

law pdfpage_printed_auto_sem_rotulo:
  {G.printedLabel(Nil{}, G.OffsetAuto{}, 3n) == "" : String}

law pdfpage_printed_offset_positivo:
  {G.printedLabel(Nil{}, G.OffsetValue{False{}, 2n}, 1n) == "3" : String}

law pdfpage_printed_offset_negativo:
  {G.printedLabel(Nil{}, G.OffsetValue{True{}, 3n}, 5n) == "2" : String}

law pdfpage_printed_offset_front_matter:
  {G.printedLabel(Nil{}, G.OffsetValue{True{}, 3n}, 2n) == "" : String}

law pdfpage_printed_proprio_vence:
  {G.printedLabel(labels3("i", "ii", "1"), G.OffsetValue{False{}, 9n}, 3n) == "1" : String}

law pdfpage_printed_proprio_parcial_cai_no_offset:
  {G.printedLabel(labels1("i"), G.OffsetValue{False{}, 4n}, 2n) == "6" : String}

law pdfpage_printed_proprio_vazio_cai_no_offset:
  {G.printedLabel(labels2("", "ii"), G.OffsetAuto{}, 1n) == "" : String}

# ---------- resolver o que foi digitado no campo impresso ----------

law pdfpage_resolve_proprio_exato:
  {G.resolvePrinted(labels3("i", "ii", "1"), G.OffsetAuto{}, 10n, 1n, "ii") == Some{2n} : Maybe<&2, Nat>}

law pdfpage_resolve_proprio_caixa_ignorada:
  {G.resolvePrinted(labels1("IV"), G.OffsetAuto{}, 10n, 1n, "iv") == Some{1n} : Maybe<&2, Nat>}

# Rótulo repetido anda em ciclo: depois da atual; sem depois, volta à primeira.
law pdfpage_resolve_proprio_repetido_ciclo:
  {G.resolvePrinted(labels3("i", "ii", "i"), G.OffsetAuto{}, 10n, 1n, "i") == Some{3n} : Maybe<&2, Nat>}

law pdfpage_resolve_proprio_repetido_volta:
  {G.resolvePrinted(labels3("i", "ii", "i"), G.OffsetAuto{}, 10n, 3n, "i") == Some{1n} : Maybe<&2, Nat>}

law pdfpage_resolve_proprio_ausente:
  {G.resolvePrinted(labels1("i"), G.OffsetAuto{}, 10n, 1n, "zz") == None{} : Maybe<&2, Nat>}

law pdfpage_resolve_proprio_fora_do_total:
  {G.resolvePrinted(labels2("i", "ii"), G.OffsetAuto{}, 1n, 1n, "ii") == None{} : Maybe<&2, Nat>}

law pdfpage_resolve_sem_rotulo_e_fisica:
  {G.resolvePrinted(Nil{}, G.OffsetAuto{}, 10n, 1n, "5") == Some{5n} : Maybe<&2, Nat>}

law pdfpage_resolve_sem_rotulo_nao_numerico:
  {G.resolvePrinted(Nil{}, G.OffsetAuto{}, 10n, 1n, "abc") == None{} : Maybe<&2, Nat>}

law pdfpage_resolve_sem_rotulo_zero:
  {G.resolvePrinted(Nil{}, G.OffsetAuto{}, 10n, 1n, "0") == None{} : Maybe<&2, Nat>}

law pdfpage_resolve_offset_negativo:
  {G.resolvePrinted(Nil{}, G.OffsetValue{True{}, 3n}, 10n, 1n, "2") == Some{5n} : Maybe<&2, Nat>}

law pdfpage_resolve_offset_positivo:
  {G.resolvePrinted(Nil{}, G.OffsetValue{False{}, 2n}, 10n, 1n, "5") == Some{3n} : Maybe<&2, Nat>}

law pdfpage_resolve_offset_positivo_abaixo:
  {G.resolvePrinted(Nil{}, G.OffsetValue{False{}, 2n}, 10n, 1n, "1") == None{} : Maybe<&2, Nat>}

law pdfpage_resolve_espaco_ignorado:
  {G.resolvePrinted(Nil{}, G.OffsetAuto{}, 10n, 1n, "  4 ") == Some{4n} : Maybe<&2, Nat>}

law pdfpage_resolve_vazio:
  {G.resolvePrinted(labels1("i"), G.OffsetAuto{}, 10n, 1n, "   ") == None{} : Maybe<&2, Nat>}

# ---------- segmentos de destaque (dado: texto original + hit) ----------

law pdfpage_hl_none:
  {G.hlSegments("abc", "abc", "zz") == Con{G.PdfHlSeg{"abc", False{}}, Nil{}} : List<&2, G.PdfHlSeg>}

law pdfpage_hl_empty_term:
  {G.hlSegments("abc", "abc", "") == Con{G.PdfHlSeg{"abc", False{}}, Nil{}} : List<&2, G.PdfHlSeg>}

law pdfpage_hl_two_hits:
  {G.hlSegments("abcabc", "abcabc", "ab") == Con{G.PdfHlSeg{"ab", True{}}, Con{G.PdfHlSeg{"c", False{}}, Con{G.PdfHlSeg{"ab", True{}}, Con{G.PdfHlSeg{"c", False{}}, Nil{}}}}} : List<&2, G.PdfHlSeg>}

law pdfpage_hl_no_overlap:
  {G.hlSegments("aaa", "aaa", "aa") == Con{G.PdfHlSeg{"aa", True{}}, Con{G.PdfHlSeg{"a", False{}}, Nil{}}} : List<&2, G.PdfHlSeg>}

law pdfpage_hl_single_char:
  {G.hlSegments("aba", "aba", "a") == Con{G.PdfHlSeg{"a", True{}}, Con{G.PdfHlSeg{"b", False{}}, Con{G.PdfHlSeg{"a", True{}}, Nil{}}}} : List<&2, G.PdfHlSeg>}

law pdfpage_hl_hit_is_original:
  {G.hlSegments("Ação", "acao", "ca") == Con{G.PdfHlSeg{"A", False{}}, Con{G.PdfHlSeg{"çã", True{}}, Con{G.PdfHlSeg{"o", False{}}, Nil{}}}} : List<&2, G.PdfHlSeg>}

law pdfpage_hl_prefix:
  {G.hlSegments("ab", "ab", "a") == Con{G.PdfHlSeg{"a", True{}}, Con{G.PdfHlSeg{"b", False{}}, Nil{}}} : List<&2, G.PdfHlSeg>}
