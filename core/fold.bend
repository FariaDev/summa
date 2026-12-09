import Base

# ---------- dobra de acentos pt-BR + caixa ----------

# Um caractere como string de um caractere.
def charStr(c: Char) -> String:
  SCon{c, SNil{}}

def asciiUpper(+code: U32) -> Bool:
  Bool.and(U32.is_ge(code, 65), U32.is_le(code, 90))

# A-Z viram a-z; combinantes não têm caixa.
def foldChar.ascii(code: U32) -> String:
  charStr(Char.from_u32(U32.add(code, 32)))

# Latin-1: NFD (base + marca) seguido de toLowerCase, como o JS faz com
# `normalize("NFD").toLowerCase()` — â = "a" + U+0302, ç = "c" + U+0327 etc.
# Caracteres sem decomposição (×, æ, ß, ð, ÷, ø, þ) passam iguais.
def foldChar.latin(c: Char, code: U32) -> String:
  match code:
    case 192:
      "a\u{0300}"
    case 193:
      "a\u{0301}"
    case 194:
      "a\u{0302}"
    case 195:
      "a\u{0303}"
    case 196:
      "a\u{0308}"
    case 197:
      "a\u{030A}"
    case 198:
      "æ"
    case 199:
      "c\u{0327}"
    case 200:
      "e\u{0300}"
    case 201:
      "e\u{0301}"
    case 202:
      "e\u{0302}"
    case 203:
      "e\u{0308}"
    case 204:
      "i\u{0300}"
    case 205:
      "i\u{0301}"
    case 206:
      "i\u{0302}"
    case 207:
      "i\u{0308}"
    case 208:
      "ð"
    case 209:
      "n\u{0303}"
    case 210:
      "o\u{0300}"
    case 211:
      "o\u{0301}"
    case 212:
      "o\u{0302}"
    case 213:
      "o\u{0303}"
    case 214:
      "o\u{0308}"
    case 216:
      "ø"
    case 217:
      "u\u{0300}"
    case 218:
      "u\u{0301}"
    case 219:
      "u\u{0302}"
    case 220:
      "u\u{0308}"
    case 221:
      "y\u{0301}"
    case 222:
      "þ"
    case 224:
      "a\u{0300}"
    case 225:
      "a\u{0301}"
    case 226:
      "a\u{0302}"
    case 227:
      "a\u{0303}"
    case 228:
      "a\u{0308}"
    case 229:
      "a\u{030A}"
    case 231:
      "c\u{0327}"
    case 232:
      "e\u{0300}"
    case 233:
      "e\u{0301}"
    case 234:
      "e\u{0302}"
    case 235:
      "e\u{0308}"
    case 236:
      "i\u{0300}"
    case 237:
      "i\u{0301}"
    case 238:
      "i\u{0302}"
    case 239:
      "i\u{0308}"
    case 241:
      "n\u{0303}"
    case 242:
      "o\u{0300}"
    case 243:
      "o\u{0301}"
    case 244:
      "o\u{0302}"
    case 245:
      "o\u{0303}"
    case 246:
      "o\u{0308}"
    case 249:
      "u\u{0300}"
    case 250:
      "u\u{0301}"
    case 251:
      "u\u{0302}"
    case 252:
      "u\u{0308}"
    case 253:
      "y\u{0301}"
    case 255:
      "y\u{0308}"
    case 902:
      "α\u{0301}"
    case 904:
      "ε\u{0301}"
    case 905:
      "η\u{0301}"
    case 906:
      "ι\u{0301}"
    case 908:
      "ο\u{0301}"
    case 910:
      "υ\u{0301}"
    case 911:
      "ω\u{0301}"
    case 938:
      "ι\u{0308}"
    case 939:
      "υ\u{0308}"
    case 940:
      "α\u{0301}"
    case 941:
      "ε\u{0301}"
    case 942:
      "η\u{0301}"
    case 943:
      "ι\u{0301}"
    case 944:
      "υ\u{0301}"
    case 970:
      "ι\u{0308}"
    case 971:
      "υ\u{0308}"
    case 972:
      "ο\u{0301}"
    case 973:
      "ι\u{0308}\u{0301}"
    case 974:
      "υ\u{0308}\u{0301}"
    case 976:
      "ω\u{0301}"
    case 1028:
      "е\u{0300}"
    case 1029:
      "е\u{0308}"
    case 1033:
      "и\u{0300}"
    case 1039:
      "у\u{0306}"
    case 1077:
      "е\u{0300}"
    case 1081:
      "и\u{0300}"
    case 1105:
      "е\u{0308}"
    case 1111:
      "у\u{0306}"
    case _:
      charStr(c)

def foldChar.greekUpper(+code: U32) -> Bool:
  Bool.or(
    Bool.and(U32.is_ge(code, 913), U32.is_le(code, 929)),
    Bool.and(U32.is_ge(code, 931), U32.is_le(code, 937))
  )

def foldChar.cyrillicUpper(+code: U32) -> Bool:
  Bool.and(U32.is_ge(code, 1040), U32.is_le(code, 1071))

def foldChar.cyrillic(+c: Char, +code: U32, upper: Bool) -> String:
  match upper:
    case True{}:
      charStr(Char.from_u32(U32.add(code, 32)))
    case False{}:
      foldChar.latin(c, code)

def foldChar.greek(+c: Char, +code: U32, upper: Bool) -> String:
  match upper:
    case True{}:
      charStr(Char.from_u32(U32.add(code, 32)))
    case False{}:
      foldChar.cyrillic(c, code, foldChar.cyrillicUpper(code))

def foldChar.if(+c: Char, +code: U32, upper: Bool) -> String:
  match upper:
    case True{}:
      foldChar.ascii(code)
    case False{}:
      foldChar.greek(c, code, foldChar.greekUpper(code))

def foldChar.go(c: Char, +code: U32) -> String:
  foldChar.if(c, code, asciiUpper(code))

# Um caractere dobrado para a forma NFD + minúscula.
def foldChar(+c: Char) -> String:
  foldChar.go(c, Char.to_u32(c))

# NFD + minúscula, como `name.normalize("NFD").toLowerCase()` do host.
def normalize(s: String) -> String:
  match s:
    case SNil{}:
      SNil{}
    case SCon{h, t}:
      String.append(foldChar(h), normalize(t))

# A agulha (não vazia) aparece no nome? O host de hoje ignora agulha vazia.
def matchesAny.hit(n: String, +needle: String) -> Bool:
  Bool.and(Bool.not(String.is_empty(needle)), String.contains(n, needle))

def matchesAny.any(+n: String, needles: List<String>) -> Bool:
  match needles:
    case Nil{}:
      False{}
    case Con{h, t}:
      Bool.or(matchesAny.hit(n, normalize(h)), matchesAny.any(n, t))

def matchesAny(name: String, needles: List<String>) -> Bool:
  matchesAny.any(normalize(name), needles)

# Branco é mais que o espaço ASCII do String.trim (#662): o núcleo sozinho
# lia pergunta só de NBSP/espaços Unicode como texto. O conjunto é o do
# trim do JavaScript, que as fronteiras JS já aplicam.
def ehBranco.faixa(+code: U32, +lo: U32, +hi: U32) -> Bool:
  Bool.and(U32.is_ge(code, lo), U32.is_le(code, hi))

def ehBranco.contiguos(+code: U32) -> Bool:
  Bool.or(
    ehBranco.faixa(code, 9, 13),
    ehBranco.faixa(code, 8192, 8202)
  )

def ehBranco(+c: Char) -> Bool:
  +u = Char.to_u32(c)
  Bool.or(
    ehBranco.contiguos(u),
    Bool.or(
      Bool.or(U32.is_eq(u, 32), U32.is_eq(u, 160)),
      Bool.or(
        Bool.or(U32.is_eq(u, 5760), U32.is_eq(u, 8232)),
        Bool.or(
          Bool.or(U32.is_eq(u, 8233), U32.is_eq(u, 8239)),
          Bool.or(U32.is_eq(u, 8287), Bool.or(U32.is_eq(u, 12288), U32.is_eq(u, 65279)))
        )
      )
    )
  )

def soBrancos(s: String) -> Bool:
  match s:
    case SNil{}:
      True{}
    case SCon{h, t}:
      Bool.and(ehBranco(h), soBrancos(t))
