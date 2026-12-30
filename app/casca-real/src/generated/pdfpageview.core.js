// GERADO de core/pdfpageview.bend por `bun core/build.mjs` — não editar à mão.
// core/pdfpageview.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_divmod(a, b) {
  return b === 0 ? { $: "Tuple", fst: 0, snd: a } : { $: "Tuple", fst: Math.trunc(a / b), snd: a % b };
}
function nat_chk(n) {
  if (n > 281474976710655) {
    throw "bend: a Nat past the largest immediate 2^48-1";
  }
  return n;
}
function nat_in(n) {
  if (!Number.isInteger(n) || n < 0 || n > 2 ** 53) {
    throw "bend: expected a Nat host number: an integer from 0 to 2^53";
  }
  return n;
}
var char_new = function char_new(c) {
  return c < 55296 || c >= 57344 && c <= 1114111 ? String.fromCodePoint(c) : String.fromCharCode(56320, c >>> 22, c >>> 11 & 2047, c & 2047);
};
function char_len(s, at = 0) {
  return s[at] === "\uDC00" ? 4 : s.codePointAt(at) > 65535 ? 2 : 1;
}
function char_code(s) {
  return s.length < 4 ? s.codePointAt(0) : (s.charCodeAt(1) << 22 | s.charCodeAt(2) << 11 | s.charCodeAt(3)) >>> 0;
}
function str_out(s) {
  return s.replace(/\uDC00[^]{3}/gu, "�");
}
function str_in(s) {
  return s.replace(/\p{Cs}/gu, "�");
}
function run_loop(r) {
  while (r !== null && typeof r === "object" && r.$ === "$JMP") {
    r = r.f(r.x);
  }
  return r;
}
function run_lib(f, n) {
  return (...a) => a.length < n ? run_lib((...b) => f(...a, ...b), n - a.length) : run_loop(f(...a));
}
var $0eff = Object.create(null);
var io_file_append = new Set;
function $rotationStep() {
  return 90;
}
function $rotationNext(_rotation_0) {
  const _x_0 = $$rotationStep();
  return $Nat_mod(nat_chk(_rotation_0 + _x_0), 360);
}
function $rotationValid(_rotation_0) {
  if (_rotation_0 == 0) {
    return true;
  } else if (_rotation_0 == 1) {
    return false;
  } else if (_rotation_0 == 2) {
    return false;
  } else if (_rotation_0 == 3) {
    return false;
  } else if (_rotation_0 == 4) {
    return false;
  } else if (_rotation_0 == 5) {
    return false;
  } else if (_rotation_0 == 6) {
    return false;
  } else if (_rotation_0 == 7) {
    return false;
  } else if (_rotation_0 == 8) {
    return false;
  } else if (_rotation_0 == 9) {
    return false;
  } else if (_rotation_0 == 10) {
    return false;
  } else if (_rotation_0 == 11) {
    return false;
  } else if (_rotation_0 == 12) {
    return false;
  } else if (_rotation_0 == 13) {
    return false;
  } else if (_rotation_0 == 14) {
    return false;
  } else if (_rotation_0 == 15) {
    return false;
  } else if (_rotation_0 == 16) {
    return false;
  } else if (_rotation_0 == 17) {
    return false;
  } else if (_rotation_0 == 18) {
    return false;
  } else if (_rotation_0 == 19) {
    return false;
  } else if (_rotation_0 == 20) {
    return false;
  } else if (_rotation_0 == 21) {
    return false;
  } else if (_rotation_0 == 22) {
    return false;
  } else if (_rotation_0 == 23) {
    return false;
  } else if (_rotation_0 == 24) {
    return false;
  } else if (_rotation_0 == 25) {
    return false;
  } else if (_rotation_0 == 26) {
    return false;
  } else if (_rotation_0 == 27) {
    return false;
  } else if (_rotation_0 == 28) {
    return false;
  } else if (_rotation_0 == 29) {
    return false;
  } else if (_rotation_0 == 30) {
    return false;
  } else if (_rotation_0 == 31) {
    return false;
  } else if (_rotation_0 == 32) {
    return false;
  } else if (_rotation_0 == 33) {
    return false;
  } else if (_rotation_0 == 34) {
    return false;
  } else if (_rotation_0 == 35) {
    return false;
  } else if (_rotation_0 == 36) {
    return false;
  } else if (_rotation_0 == 37) {
    return false;
  } else if (_rotation_0 == 38) {
    return false;
  } else if (_rotation_0 == 39) {
    return false;
  } else if (_rotation_0 == 40) {
    return false;
  } else if (_rotation_0 == 41) {
    return false;
  } else if (_rotation_0 == 42) {
    return false;
  } else if (_rotation_0 == 43) {
    return false;
  } else if (_rotation_0 == 44) {
    return false;
  } else if (_rotation_0 == 45) {
    return false;
  } else if (_rotation_0 == 46) {
    return false;
  } else if (_rotation_0 == 47) {
    return false;
  } else if (_rotation_0 == 48) {
    return false;
  } else if (_rotation_0 == 49) {
    return false;
  } else if (_rotation_0 == 50) {
    return false;
  } else if (_rotation_0 == 51) {
    return false;
  } else if (_rotation_0 == 52) {
    return false;
  } else if (_rotation_0 == 53) {
    return false;
  } else if (_rotation_0 == 54) {
    return false;
  } else if (_rotation_0 == 55) {
    return false;
  } else if (_rotation_0 == 56) {
    return false;
  } else if (_rotation_0 == 57) {
    return false;
  } else if (_rotation_0 == 58) {
    return false;
  } else if (_rotation_0 == 59) {
    return false;
  } else if (_rotation_0 == 60) {
    return false;
  } else if (_rotation_0 == 61) {
    return false;
  } else if (_rotation_0 == 62) {
    return false;
  } else if (_rotation_0 == 63) {
    return false;
  } else if (_rotation_0 == 64) {
    return false;
  } else if (_rotation_0 == 65) {
    return false;
  } else if (_rotation_0 == 66) {
    return false;
  } else if (_rotation_0 == 67) {
    return false;
  } else if (_rotation_0 == 68) {
    return false;
  } else if (_rotation_0 == 69) {
    return false;
  } else if (_rotation_0 == 70) {
    return false;
  } else if (_rotation_0 == 71) {
    return false;
  } else if (_rotation_0 == 72) {
    return false;
  } else if (_rotation_0 == 73) {
    return false;
  } else if (_rotation_0 == 74) {
    return false;
  } else if (_rotation_0 == 75) {
    return false;
  } else if (_rotation_0 == 76) {
    return false;
  } else if (_rotation_0 == 77) {
    return false;
  } else if (_rotation_0 == 78) {
    return false;
  } else if (_rotation_0 == 79) {
    return false;
  } else if (_rotation_0 == 80) {
    return false;
  } else if (_rotation_0 == 81) {
    return false;
  } else if (_rotation_0 == 82) {
    return false;
  } else if (_rotation_0 == 83) {
    return false;
  } else if (_rotation_0 == 84) {
    return false;
  } else if (_rotation_0 == 85) {
    return false;
  } else if (_rotation_0 == 86) {
    return false;
  } else if (_rotation_0 == 87) {
    return false;
  } else if (_rotation_0 == 88) {
    return false;
  } else if (_rotation_0 == 89) {
    return false;
  } else if (_rotation_0 == 90) {
    return true;
  } else if (_rotation_0 == 91) {
    return false;
  } else if (_rotation_0 == 92) {
    return false;
  } else if (_rotation_0 == 93) {
    return false;
  } else if (_rotation_0 == 94) {
    return false;
  } else if (_rotation_0 == 95) {
    return false;
  } else if (_rotation_0 == 96) {
    return false;
  } else if (_rotation_0 == 97) {
    return false;
  } else if (_rotation_0 == 98) {
    return false;
  } else if (_rotation_0 == 99) {
    return false;
  } else if (_rotation_0 == 100) {
    return false;
  } else if (_rotation_0 == 101) {
    return false;
  } else if (_rotation_0 == 102) {
    return false;
  } else if (_rotation_0 == 103) {
    return false;
  } else if (_rotation_0 == 104) {
    return false;
  } else if (_rotation_0 == 105) {
    return false;
  } else if (_rotation_0 == 106) {
    return false;
  } else if (_rotation_0 == 107) {
    return false;
  } else if (_rotation_0 == 108) {
    return false;
  } else if (_rotation_0 == 109) {
    return false;
  } else if (_rotation_0 == 110) {
    return false;
  } else if (_rotation_0 == 111) {
    return false;
  } else if (_rotation_0 == 112) {
    return false;
  } else if (_rotation_0 == 113) {
    return false;
  } else if (_rotation_0 == 114) {
    return false;
  } else if (_rotation_0 == 115) {
    return false;
  } else if (_rotation_0 == 116) {
    return false;
  } else if (_rotation_0 == 117) {
    return false;
  } else if (_rotation_0 == 118) {
    return false;
  } else if (_rotation_0 == 119) {
    return false;
  } else if (_rotation_0 == 120) {
    return false;
  } else if (_rotation_0 == 121) {
    return false;
  } else if (_rotation_0 == 122) {
    return false;
  } else if (_rotation_0 == 123) {
    return false;
  } else if (_rotation_0 == 124) {
    return false;
  } else if (_rotation_0 == 125) {
    return false;
  } else if (_rotation_0 == 126) {
    return false;
  } else if (_rotation_0 == 127) {
    return false;
  } else if (_rotation_0 == 128) {
    return false;
  } else if (_rotation_0 == 129) {
    return false;
  } else if (_rotation_0 == 130) {
    return false;
  } else if (_rotation_0 == 131) {
    return false;
  } else if (_rotation_0 == 132) {
    return false;
  } else if (_rotation_0 == 133) {
    return false;
  } else if (_rotation_0 == 134) {
    return false;
  } else if (_rotation_0 == 135) {
    return false;
  } else if (_rotation_0 == 136) {
    return false;
  } else if (_rotation_0 == 137) {
    return false;
  } else if (_rotation_0 == 138) {
    return false;
  } else if (_rotation_0 == 139) {
    return false;
  } else if (_rotation_0 == 140) {
    return false;
  } else if (_rotation_0 == 141) {
    return false;
  } else if (_rotation_0 == 142) {
    return false;
  } else if (_rotation_0 == 143) {
    return false;
  } else if (_rotation_0 == 144) {
    return false;
  } else if (_rotation_0 == 145) {
    return false;
  } else if (_rotation_0 == 146) {
    return false;
  } else if (_rotation_0 == 147) {
    return false;
  } else if (_rotation_0 == 148) {
    return false;
  } else if (_rotation_0 == 149) {
    return false;
  } else if (_rotation_0 == 150) {
    return false;
  } else if (_rotation_0 == 151) {
    return false;
  } else if (_rotation_0 == 152) {
    return false;
  } else if (_rotation_0 == 153) {
    return false;
  } else if (_rotation_0 == 154) {
    return false;
  } else if (_rotation_0 == 155) {
    return false;
  } else if (_rotation_0 == 156) {
    return false;
  } else if (_rotation_0 == 157) {
    return false;
  } else if (_rotation_0 == 158) {
    return false;
  } else if (_rotation_0 == 159) {
    return false;
  } else if (_rotation_0 == 160) {
    return false;
  } else if (_rotation_0 == 161) {
    return false;
  } else if (_rotation_0 == 162) {
    return false;
  } else if (_rotation_0 == 163) {
    return false;
  } else if (_rotation_0 == 164) {
    return false;
  } else if (_rotation_0 == 165) {
    return false;
  } else if (_rotation_0 == 166) {
    return false;
  } else if (_rotation_0 == 167) {
    return false;
  } else if (_rotation_0 == 168) {
    return false;
  } else if (_rotation_0 == 169) {
    return false;
  } else if (_rotation_0 == 170) {
    return false;
  } else if (_rotation_0 == 171) {
    return false;
  } else if (_rotation_0 == 172) {
    return false;
  } else if (_rotation_0 == 173) {
    return false;
  } else if (_rotation_0 == 174) {
    return false;
  } else if (_rotation_0 == 175) {
    return false;
  } else if (_rotation_0 == 176) {
    return false;
  } else if (_rotation_0 == 177) {
    return false;
  } else if (_rotation_0 == 178) {
    return false;
  } else if (_rotation_0 == 179) {
    return false;
  } else if (_rotation_0 == 180) {
    return true;
  } else if (_rotation_0 == 181) {
    return false;
  } else if (_rotation_0 == 182) {
    return false;
  } else if (_rotation_0 == 183) {
    return false;
  } else if (_rotation_0 == 184) {
    return false;
  } else if (_rotation_0 == 185) {
    return false;
  } else if (_rotation_0 == 186) {
    return false;
  } else if (_rotation_0 == 187) {
    return false;
  } else if (_rotation_0 == 188) {
    return false;
  } else if (_rotation_0 == 189) {
    return false;
  } else if (_rotation_0 == 190) {
    return false;
  } else if (_rotation_0 == 191) {
    return false;
  } else if (_rotation_0 == 192) {
    return false;
  } else if (_rotation_0 == 193) {
    return false;
  } else if (_rotation_0 == 194) {
    return false;
  } else if (_rotation_0 == 195) {
    return false;
  } else if (_rotation_0 == 196) {
    return false;
  } else if (_rotation_0 == 197) {
    return false;
  } else if (_rotation_0 == 198) {
    return false;
  } else if (_rotation_0 == 199) {
    return false;
  } else if (_rotation_0 == 200) {
    return false;
  } else if (_rotation_0 == 201) {
    return false;
  } else if (_rotation_0 == 202) {
    return false;
  } else if (_rotation_0 == 203) {
    return false;
  } else if (_rotation_0 == 204) {
    return false;
  } else if (_rotation_0 == 205) {
    return false;
  } else if (_rotation_0 == 206) {
    return false;
  } else if (_rotation_0 == 207) {
    return false;
  } else if (_rotation_0 == 208) {
    return false;
  } else if (_rotation_0 == 209) {
    return false;
  } else if (_rotation_0 == 210) {
    return false;
  } else if (_rotation_0 == 211) {
    return false;
  } else if (_rotation_0 == 212) {
    return false;
  } else if (_rotation_0 == 213) {
    return false;
  } else if (_rotation_0 == 214) {
    return false;
  } else if (_rotation_0 == 215) {
    return false;
  } else if (_rotation_0 == 216) {
    return false;
  } else if (_rotation_0 == 217) {
    return false;
  } else if (_rotation_0 == 218) {
    return false;
  } else if (_rotation_0 == 219) {
    return false;
  } else if (_rotation_0 == 220) {
    return false;
  } else if (_rotation_0 == 221) {
    return false;
  } else if (_rotation_0 == 222) {
    return false;
  } else if (_rotation_0 == 223) {
    return false;
  } else if (_rotation_0 == 224) {
    return false;
  } else if (_rotation_0 == 225) {
    return false;
  } else if (_rotation_0 == 226) {
    return false;
  } else if (_rotation_0 == 227) {
    return false;
  } else if (_rotation_0 == 228) {
    return false;
  } else if (_rotation_0 == 229) {
    return false;
  } else if (_rotation_0 == 230) {
    return false;
  } else if (_rotation_0 == 231) {
    return false;
  } else if (_rotation_0 == 232) {
    return false;
  } else if (_rotation_0 == 233) {
    return false;
  } else if (_rotation_0 == 234) {
    return false;
  } else if (_rotation_0 == 235) {
    return false;
  } else if (_rotation_0 == 236) {
    return false;
  } else if (_rotation_0 == 237) {
    return false;
  } else if (_rotation_0 == 238) {
    return false;
  } else if (_rotation_0 == 239) {
    return false;
  } else if (_rotation_0 == 240) {
    return false;
  } else if (_rotation_0 == 241) {
    return false;
  } else if (_rotation_0 == 242) {
    return false;
  } else if (_rotation_0 == 243) {
    return false;
  } else if (_rotation_0 == 244) {
    return false;
  } else if (_rotation_0 == 245) {
    return false;
  } else if (_rotation_0 == 246) {
    return false;
  } else if (_rotation_0 == 247) {
    return false;
  } else if (_rotation_0 == 248) {
    return false;
  } else if (_rotation_0 == 249) {
    return false;
  } else if (_rotation_0 == 250) {
    return false;
  } else if (_rotation_0 == 251) {
    return false;
  } else if (_rotation_0 == 252) {
    return false;
  } else if (_rotation_0 == 253) {
    return false;
  } else if (_rotation_0 == 254) {
    return false;
  } else if (_rotation_0 == 255) {
    return false;
  } else if (_rotation_0 == 256) {
    return false;
  } else if (_rotation_0 == 257) {
    return false;
  } else if (_rotation_0 == 258) {
    return false;
  } else if (_rotation_0 == 259) {
    return false;
  } else if (_rotation_0 == 260) {
    return false;
  } else if (_rotation_0 == 261) {
    return false;
  } else if (_rotation_0 == 262) {
    return false;
  } else if (_rotation_0 == 263) {
    return false;
  } else if (_rotation_0 == 264) {
    return false;
  } else if (_rotation_0 == 265) {
    return false;
  } else if (_rotation_0 == 266) {
    return false;
  } else if (_rotation_0 == 267) {
    return false;
  } else if (_rotation_0 == 268) {
    return false;
  } else if (_rotation_0 == 269) {
    return false;
  } else if (_rotation_0 == 270) {
    return true;
  } else {
    return false;
  }
}
function $rotationNormalize_if(_rotation_0, _valid_0) {
  if (_valid_0) {
    return _rotation_0;
  } else {
    return 0;
  }
}
function $rotationNormalize(_rotation_0) {
  return $rotationNormalize_if(_rotation_0, $$rotationValid(_rotation_0));
}
function $printedOffsetLabel_positive(_n_0) {
  if (_n_0 == 0) {
    return "";
  } else {
    return $Nat_show(_n_0);
  }
}
function $printedOffsetLabel_signed(_negative_0, _magnitude_0, _physical_0) {
  if (_negative_0) {
    return $printedOffsetLabel_positive(_physical_0 < _magnitude_0 ? 0 : _physical_0 - _magnitude_0);
  } else {
    return $Nat_show(nat_chk(_physical_0 + _magnitude_0));
  }
}
function $printedOffsetLabel(_offset_0, _physical_0) {
  if (_offset_0.$ === "OffsetAuto") {
    return "";
  } else {
    const _negative_0 = _offset_0["negative"];
    const _magnitude_0 = _offset_0["magnitude"];
    return $printedOffsetLabel_signed(_negative_0, _magnitude_0, _physical_0);
  }
}
function $printedLabel_own_if(_label_0, _offset_0, _physical_0, _empty_0) {
  if (_empty_0) {
    return $printedOffsetLabel(_offset_0, _physical_0);
  } else {
    return _label_0;
  }
}
function $printedLabel_own(_label_0, _offset_0, _physical_0) {
  return $printedLabel_own_if(_label_0, _offset_0, _physical_0, $$String_is_empty(_label_0));
}
function $printedLabel_go($0, $1, $2, $3) {
  for (;; ) {
    {
      const _own_0 = $0;
      const _offset_0 = $1;
      const _original_0 = $2;
      const _i_0 = $3;
      if (_own_0.$ === "Nil") {
        return $printedOffsetLabel(_offset_0, _original_0);
      } else {
        const _h_0 = _own_0["head"];
        const _t_0 = _own_0["tail"];
        if (_i_0 == 0) {
          return $printedLabel_own(_h_0, _offset_0, _original_0);
        } else {
          const _p_0 = _i_0 - 1;
          $0 = _t_0;
          $1 = _offset_0;
          $2 = _original_0;
          $3 = _p_0;
          continue;
        }
      }
    }
  }
}
function $printedLabel(_own_0, _offset_0, _physical_0) {
  return $printedLabel_go(_own_0, _offset_0, _physical_0, _physical_0 < 1 ? 0 : _physical_0 - 1);
}
function $isDigitChar(_c_0) {
  const _u_0 = $$Char_to_u32(_c_0);
  return $Bool_and(_u_0 >= 48, _u_0 <= 57);
}
function $printedDigits_go($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _ok_0 = $1;
      if (_s_0 === "") {
        return _ok_0;
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        $0 = _t_0;
        $1 = $$Bool_and(_ok_0, $$isDigitChar(_h_0));
        continue;
      }
    }
  }
}
function $printedDigits(_text_0) {
  return $printedDigits_go(_text_0, true);
}
function $printedNumber_parsed(_parsed_0) {
  if (_parsed_0.$ === "Some") {
    const _n_0 = _parsed_0["value"];
    return { $: "Some", value: _n_0 };
  } else {
    return { $: "None" };
  }
}
function $printedNumber_if(_text_0, _empty_0, _digits_0) {
  if (_empty_0) {
    return { $: "None" };
  } else {
    if (!_digits_0) {
      return { $: "None" };
    } else {
      return $printedNumber_parsed($$U32_read(_text_0));
    }
  }
}
function $printedNumber(_text_0) {
  return $printedNumber_if(_text_0, $$String_is_empty(_text_0), $$printedDigits(_text_0));
}
function $printedMatches_cmp(_candidate_0, _text_0, _fold_0) {
  if (!_fold_0) {
    return $String_eq(_candidate_0, _text_0);
  } else {
    return $String_eq($$String_to_lower(_candidate_0), $$String_to_lower(_text_0));
  }
}
function $printedMatches_push(_out_0, _n_0, _same_0) {
  if (_same_0) {
    return $List_append(_out_0, { $: "Con", head: _n_0, tail: { $: "Nil" } });
  } else {
    return _out_0;
  }
}
function $printedMatches_go($0, $1, $2, $3, $4) {
  for (;; ) {
    {
      const _own_0 = $0;
      const _text_0 = $1;
      const _fold_0 = $2;
      const _n_0 = $3;
      const _out_0 = $4;
      if (_own_0.$ === "Nil") {
        return _out_0;
      } else {
        const _h_0 = _own_0["head"];
        const _t_0 = _own_0["tail"];
        $0 = _t_0;
        $1 = _text_0;
        $2 = _fold_0;
        $3 = nat_chk(_n_0 + 1);
        $4 = $$printedMatches_push(_out_0, _n_0, $$printedMatches_cmp(_h_0, _text_0, _fold_0));
        continue;
      }
    }
  }
}
function $printedPick_first_if(_first_0, _candidate_0, _zero_0) {
  if (_zero_0) {
    return _candidate_0;
  } else {
    return _first_0;
  }
}
function $printedPick_first(_first_0, _candidate_0) {
  return $printedPick_first_if(_first_0, _candidate_0, $$Nat_is_eq(_first_0, 0));
}
function $printedPick_best_min_if(_candidate_0, _best_0, _lt_0) {
  if (_lt_0) {
    return _candidate_0;
  } else {
    return _best_0;
  }
}
function $printedPick_best_min(_candidate_0, _best_0) {
  return $printedPick_best_min_if(_candidate_0, _best_0, _candidate_0 < _best_0);
}
function $printedPick_best_none(_best_0, _candidate_0, _zero_0) {
  if (_zero_0) {
    return _candidate_0;
  } else {
    return $printedPick_best_min(_candidate_0, _best_0);
  }
}
function $printedPick_best_if(_best_0, _candidate_0, _current_0, _gt_0) {
  if (!_gt_0) {
    return _best_0;
  } else {
    return $printedPick_best_none(_best_0, _candidate_0, $$Nat_is_eq(_best_0, 0));
  }
}
function $printedPick_best(_best_0, _candidate_0, _current_0) {
  return $printedPick_best_if(_best_0, _candidate_0, _current_0, $$Nat_is_gt(_candidate_0, _current_0));
}
function $printedPick_fin_if(_first_0, _best_0, _zero_0) {
  if (_zero_0) {
    return _first_0;
  } else {
    return _best_0;
  }
}
function $printedPick_fin(_first_0, _best_0) {
  return $printedPick_fin_if(_first_0, _best_0, $$Nat_is_eq(_best_0, 0));
}
function $printedPick_go($0, $1, $2, $3) {
  for (;; ) {
    {
      const _matches_0 = $0;
      const _current_0 = $1;
      const _first_0 = $2;
      const _best_0 = $3;
      if (_matches_0.$ === "Nil") {
        return $printedPick_fin(_first_0, _best_0);
      } else {
        const _h_0 = _matches_0["head"];
        const _t_0 = _matches_0["tail"];
        $0 = _t_0;
        $1 = _current_0;
        $2 = $$printedPick_first(_first_0, _h_0);
        $3 = $$printedPick_best(_best_0, _h_0, _current_0);
        continue;
      }
    }
  }
}
function $resolvePrinted_inBounds_if(_page_0, _total_0, _ok_0) {
  if (_ok_0) {
    return { $: "Some", value: _page_0 };
  } else {
    return { $: "None" };
  }
}
function $resolvePrinted_inBounds(_page_0, _total_0) {
  return $resolvePrinted_inBounds_if(_page_0, _total_0, $$Bool_and($$Nat_is_ge(_page_0, 1), $$Nat_is_le(_page_0, _total_0)));
}
function $resolvePrinted_shift(_negative_0, _magnitude_0, _printed_0, _total_0) {
  if (_negative_0) {
    return $resolvePrinted_inBounds(nat_chk(_printed_0 + _magnitude_0), _total_0);
  } else {
    return $resolvePrinted_inBounds(_printed_0 < _magnitude_0 ? 0 : _printed_0 - _magnitude_0, _total_0);
  }
}
function $resolvePrinted_byOffset_value(_offset_0, _printed_0, _total_0) {
  if (_offset_0.$ === "OffsetAuto") {
    return $resolvePrinted_inBounds(_printed_0, _total_0);
  } else {
    const _negative_0 = _offset_0["negative"];
    const _magnitude_0 = _offset_0["magnitude"];
    return $resolvePrinted_shift(_negative_0, _magnitude_0, _printed_0, _total_0);
  }
}
function $resolvePrinted_byOffset_parsed(_offset_0, _total_0, _parsed_0) {
  if (_parsed_0.$ === "None") {
    return { $: "None" };
  } else {
    const _printed_0 = _parsed_0["value"];
    return $resolvePrinted_byOffset_value(_offset_0, _printed_0, _total_0);
  }
}
function $resolvePrinted_byOffset(_offset_0, _text_0, _total_0) {
  return $resolvePrinted_byOffset_parsed(_offset_0, _total_0, $$printedNumber(_text_0));
}
function $resolvePrinted_folded_matches(_text_0, _total_0, _current_0, _matches_0) {
  if (_matches_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _h_0 = _matches_0["head"];
    const _t_0 = _matches_0["tail"];
    return $resolvePrinted_inBounds($$printedPick_go({ $: "Con", head: _h_0, tail: _t_0 }, _current_0, 0, 0), _total_0);
  }
}
function $resolvePrinted_folded(_own_0, _text_0, _total_0, _current_0) {
  return $resolvePrinted_folded_matches(_text_0, _total_0, _current_0, $$printedMatches_go(_own_0, _text_0, true, 1, { $: "Nil" }));
}
function $resolvePrinted_own_matches(_own_0, _text_0, _total_0, _current_0, _matches_0) {
  if (_matches_0.$ === "Nil") {
    return $resolvePrinted_folded(_own_0, _text_0, _total_0, _current_0);
  } else {
    const _h_0 = _matches_0["head"];
    const _t_0 = _matches_0["tail"];
    return $resolvePrinted_inBounds($$printedPick_go({ $: "Con", head: _h_0, tail: _t_0 }, _current_0, 0, 0), _total_0);
  }
}
function $resolvePrinted_own(_own_0, _text_0, _total_0, _current_0) {
  return $resolvePrinted_own_matches(_own_0, _text_0, _total_0, _current_0, $$printedMatches_go(_own_0, _text_0, false, 1, { $: "Nil" }));
}
function $resolvePrinted_if(_own_0, _offset_0, _total_0, _current_0, _text_0) {
  if (_own_0.$ === "Nil") {
    return $resolvePrinted_byOffset(_offset_0, _text_0, _total_0);
  } else {
    const _h_0 = _own_0["head"];
    const _t_0 = _own_0["tail"];
    return $resolvePrinted_own({ $: "Con", head: _h_0, tail: _t_0 }, _text_0, _total_0, _current_0);
  }
}
function $resolvePrinted_empty(_own_0, _offset_0, _total_0, _current_0, _text_0, _empty_0) {
  if (_empty_0) {
    return { $: "None" };
  } else {
    return $resolvePrinted_if(_own_0, _offset_0, _total_0, _current_0, _text_0);
  }
}
function $resolvePrinted(_own_0, _offset_0, _total_0, _current_0, _text_0) {
  const _trimmed_0 = $$String_trim(_text_0);
  return $resolvePrinted_empty(_own_0, _offset_0, _total_0, _current_0, _trimmed_0, $$String_is_empty(_trimmed_0));
}
function $hlPush(_seg_0, _out_0) {
  return { $: "Con", head: _seg_0, tail: _out_0 };
}
function $hlFlush_if(_pend_0, _out_0, _empty_0) {
  if (_empty_0) {
    return _out_0;
  } else {
    return $hlPush({ $: "PdfHlSeg", text: $$String_reverse(_pend_0), hit: false }, _out_0);
  }
}
function $hlFlush(_pend_0, _out_0) {
  return $hlFlush_if(_pend_0, _out_0, $$String_is_empty(_pend_0));
}
function $hlScan($0, $1, $2, $3, $4, $5, $6, $7) {
  for (;; ) {
    {
      const _text_0 = $0;
      const _folded_0 = $1;
      const _term_0 = $2;
      const _n_0 = $3;
      const _rem_0 = $4;
      const _fact_0 = $5;
      const _pend_0 = $6;
      const _out_0 = $7;
      if (_text_0 === "") {
        return $hlFlush(_pend_0, _out_0);
      } else {
        const __0 = _text_0.slice(0, char_len(_text_0));
        const _t_0 = _text_0.slice(char_len(_text_0));
        if (_rem_0 === "") {
          if (_fact_0) {
            $0 = _t_0;
            $1 = $$String_drop(_folded_0, 1);
            $2 = _term_0;
            $3 = _n_0;
            $4 = $$String_drop(_term_0, 1);
            $5 = $$String_starts_with($$String_drop(_folded_0, 1), _term_0);
            $6 = "";
            $7 = $$hlPush({ $: "PdfHlSeg", text: $$String_take(__0 + _t_0, _n_0), hit: true }, $$hlFlush(_pend_0, _out_0));
            continue;
          } else {
            const _x_0 = $$String_take(__0 + _t_0, 1);
            $0 = _t_0;
            $1 = $$String_drop(_folded_0, 1);
            $2 = _term_0;
            $3 = _n_0;
            $4 = "";
            $5 = $$String_starts_with($$String_drop(_folded_0, 1), _term_0);
            $6 = _x_0 + _pend_0;
            $7 = _out_0;
            continue;
          }
        } else {
          const _rs_0 = _rem_0.slice(char_len(_rem_0));
          $0 = _t_0;
          $1 = $$String_drop(_folded_0, 1);
          $2 = _term_0;
          $3 = _n_0;
          $4 = _rs_0;
          $5 = $$String_starts_with($$String_drop(_folded_0, 1), _term_0);
          $6 = _pend_0;
          $7 = _out_0;
          continue;
        }
      }
    }
  }
}
function $hlSegs_go($0, $1) {
  for (;; ) {
    {
      const _segs_0 = $0;
      const _acc_0 = $1;
      if (_segs_0.$ === "Nil") {
        return _acc_0;
      } else {
        const _h_0 = _segs_0["head"];
        const _t_0 = _segs_0["tail"];
        $0 = _t_0;
        $1 = { $: "Con", head: _h_0, tail: _acc_0 };
        continue;
      }
    }
  }
}
function $hlSegments_if(_text_0, _folded_0, _term_0, _empty_0) {
  if (_empty_0) {
    return { $: "Con", head: { $: "PdfHlSeg", text: _text_0, hit: false }, tail: { $: "Nil" } };
  } else {
    return $hlSegs_go($$hlScan(_text_0, _folded_0, _term_0, [...str_out(_term_0)].length, "", $$String_starts_with(_folded_0, _term_0), "", { $: "Nil" }), { $: "Nil" });
  }
}
function $hlSegments(_text_0, _folded_0, _term_0) {
  return $hlSegments_if(_text_0, _folded_0, _term_0, $$String_is_empty(_term_0));
}
function $Nat_mod(_a_0, _b_0) {
  return $Pair_snd(nat_divmod(_a_0, _b_0));
}
function $Nat_show(_n_0) {
  const _m_0 = _n_0;
  return $Nat_show_fin(_m_0, "", $$Nat_show_put(nat_divmod(_m_0, 10)));
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $Char_to_u32(_c_0) {
  const _x_0 = char_code(_c_0);
  return _x_0;
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $U32_read(_s_0) {
  if (_s_0 === "") {
    return { $: "None" };
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $U32_read_go(_h_0 + _t_0, 0);
  }
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
}
function $String_to_lower(_s_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $$Char_to_lower(_h_0) + $$String_to_lower(_t_0);
  }
}
function $List_append(_xs_0, _ys_0) {
  if (_xs_0.$ === "Nil") {
    return _ys_0;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: _h_0, tail: $$List_append(_t_0, _ys_0) };
  }
}
function $Nat_is_eq(_a_0, _b_0) {
  return $Cmp_is_eq(cmp_new(_a_0, _b_0));
}
function $Nat_is_gt(_a_0, _b_0) {
  return $Cmp_is_gt(cmp_new(_a_0, _b_0));
}
function $Nat_is_ge(_a_0, _b_0) {
  return $Cmp_is_ge(cmp_new(_a_0, _b_0));
}
function $Nat_is_le(_a_0, _b_0) {
  return $Cmp_is_le(cmp_new(_a_0, _b_0));
}
function $String_trim(_s_0) {
  return $String_trim_end($$String_trim_start(_s_0));
}
function $String_reverse(_s_0) {
  return $String_reverse_go(_s_0, "");
}
function $String_drop($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _n_0 = $1;
      if (_s_0 === "") {
        return "";
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        if (_n_0 == 0) {
          return _h_0 + _t_0;
        } else {
          const _p_0 = _n_0 - 1;
          $0 = _t_0;
          $1 = _p_0;
          continue;
        }
      }
    }
  }
}
function $String_starts_with(_s_0, _p_0) {
  return $String_starts_with_go(_p_0, _s_0);
}
function $String_take(_s_0, _n_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    if (_n_0 == 0) {
      return "";
    } else {
      const _p_0 = _n_0 - 1;
      return _h_0 + $$String_take(_t_0, _p_0);
    }
  }
}
function $Pair_snd(_p_0) {
  const _b_0 = _p_0["snd"];
  return _b_0;
}
function $Nat_show_fin($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _g_0 = $0;
        const _acc_0 = $1;
        const _dq_0 = $2;
        const _d_0 = _dq_0["fst"];
        const _t_0 = _dq_0["snd"];
        if (_t_0 == 0) {
          return _d_0 + _acc_0;
        } else {
          $0 = _g_0;
          $1 = _t_0;
          $2 = _d_0 + _acc_0;
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _f_0 = $0;
        const _n_0 = $1;
        const _acc_0 = $2;
        if (_f_0 == 0) {
          return _acc_0;
        } else {
          const _g_0 = _f_0 - 1;
          $0 = _g_0;
          $1 = _acc_0;
          $2 = $$Nat_show_put(nat_divmod(_n_0, 10));
          $pc = 0;
          continue;
        }
      }
    }
}
function $Nat_show_put(_qr_0) {
  const _q_0 = _qr_0["fst"];
  const _r_0 = _qr_0["snd"];
  const _x_0 = nat_chk(48 + _r_0);
  return { $: "Tuple", fst: char_new(_x_0 >>> 0), snd: _q_0 };
}
function $U32_read_go($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _s_0 = $0;
        const _acc_0 = $1;
        if (_s_0 === "") {
          return { $: "Some", value: _acc_0 };
        } else {
          const _t_0 = _s_0.slice(0, char_len(_s_0));
          const _x_0 = char_code(_t_0);
          const _t_1 = _s_0.slice(char_len(_s_0));
          const _x_1 = Math.imul(_acc_0, 10) >>> 0;
          const _x_2 = _x_0 - 48 >>> 0;
          const _n_0 = _x_1 + _x_2 >>> 0;
          const _x_3 = _n_0 / 10 >>> 0;
          $0 = _t_1;
          $1 = _n_0;
          $2 = _x_3 === _acc_0;
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _t_0 = $0;
        const _n_0 = $1;
        const _ok_0 = $2;
        if (_ok_0) {
          $0 = _t_0;
          $1 = _n_0;
          $pc = 0;
          continue;
        } else {
          return { $: "None" };
        }
      }
    }
}
function $Cmp_is_eq(_c_0) {
  if (_c_0.$ === "EQ") {
    return true;
  } else {
    return false;
  }
}
function $String_order(_a_0, _b_0) {
  return $String_order_go(_a_0, _b_0, { $: "EQ" });
}
function $Char_to_lower(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = $$Bool_to_u32($$Char_is_upper(_c_0));
  const _x_2 = Math.imul(_x_1, 32) >>> 0;
  return char_new(_x_0 + _x_2 >>> 0);
}
function $Cmp_is_gt(_c_0) {
  if (_c_0.$ === "GT") {
    return true;
  } else {
    return false;
  }
}
function $Cmp_is_ge(_c_0) {
  if (_c_0.$ === "LT") {
    return false;
  } else {
    return true;
  }
}
function $Cmp_is_le(_c_0) {
  if (_c_0.$ === "GT") {
    return false;
  } else {
    return true;
  }
}
function $String_trim_end(_s_0) {
  return $String_reverse($$String_trim_start($$String_reverse(_s_0)));
}
function $String_trim_start($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _s_0 = $0;
        if (_s_0 === "") {
          return "";
        } else {
          const _h_0 = _s_0.slice(0, char_len(_s_0));
          const _t_0 = _s_0.slice(char_len(_s_0));
          $0 = _t_0;
          $1 = _h_0;
          $2 = $$Char_is_space(_h_0);
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _t_0 = $0;
        const _h_0 = $1;
        const _space_0 = $2;
        if (!_space_0) {
          return _h_0 + _t_0;
        } else {
          $0 = _t_0;
          $pc = 0;
          continue;
        }
      }
    }
}
function $String_reverse_go($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return _acc_0;
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        $0 = _t_0;
        $1 = _h_0 + _acc_0;
        continue;
      }
    }
  }
}
function $String_starts_with_go($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _p_0 = $0;
        const _s_0 = $1;
        if (_p_0 === "") {
          return true;
        } else {
          const _y_0 = _p_0.slice(0, char_len(_p_0));
          const _yt_0 = _p_0.slice(char_len(_p_0));
          if (_s_0 === "") {
            return false;
          } else {
            const _x_0 = _s_0.slice(0, char_len(_s_0));
            const _xt_0 = _s_0.slice(char_len(_s_0));
            $0 = _yt_0;
            $1 = _xt_0;
            $2 = $$Char_is_eq(_x_0, _y_0);
            $pc = 1;
            continue;
          }
        }
      }
      case 1: {
        const _pt_0 = $0;
        const _t_0 = $1;
        const _same_0 = $2;
        if (!_same_0) {
          return false;
        } else {
          $0 = _pt_0;
          $1 = _t_0;
          $pc = 0;
          continue;
        }
      }
    }
}
function $String_order_go($0, $1, $2) {
  for (;; ) {
    {
      const _a_0 = $0;
      const _b_0 = $1;
      const _c_0 = $2;
      if (_a_0 === "") {
        if (_b_0 !== "") {
          if (_c_0.$ === "EQ") {
            return { $: "LT" };
          } else {
            return _c_0;
          }
        } else {
          return _c_0;
        }
      } else {
        const _t_1 = _a_0.slice(0, char_len(_a_0));
        const _x_0 = char_code(_t_1);
        const _t_2 = _a_0.slice(char_len(_a_0));
        if (_b_0 === "") {
          if (_c_0.$ === "EQ") {
            return { $: "GT" };
          } else {
            return _c_0;
          }
        } else {
          const _t_3 = _b_0.slice(0, char_len(_b_0));
          const _y_0 = char_code(_t_3);
          const _t2_0 = _b_0.slice(char_len(_b_0));
          if (_c_0.$ === "EQ") {
            $0 = _t_2;
            $1 = _t2_0;
            $2 = cmp_new(_x_0, _y_0);
            continue;
          } else {
            return _c_0;
          }
        }
      }
    }
  }
}
function $Bool_to_u32(_b_0) {
  if (!_b_0) {
    return 0;
  } else {
    return 1;
  }
}
function $Char_is_upper(_c_0) {
  const _x_0 = char_code(_c_0);
  return $Bool_and(_x_0 >= 65, _x_0 <= 90);
}
function $Char_is_space(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = _x_0 === 32;
  const _x_2 = $$Bool_and(_x_0 >= 9, _x_0 <= 13);
  return _x_1 || _x_2;
}
function $Char_is_eq(_a_0, _b_0) {
  const _x_0 = char_code(_a_0);
  const _y_0 = char_code(_b_0);
  return _x_0 === _y_0;
}
var $$rotationStep = $rotationStep;
var $$rotationValid = $rotationValid;
var $$String_is_empty = $String_is_empty;
var $$Char_to_u32 = $Char_to_u32;
var $$isDigitChar = $isDigitChar;
var $$Bool_and = $Bool_and;
var $$U32_read = $U32_read;
var $$printedDigits = $printedDigits;
var $$String_to_lower = $String_to_lower;
var $$printedMatches_cmp = $printedMatches_cmp;
var $$printedMatches_push = $printedMatches_push;
var $$Nat_is_eq = $Nat_is_eq;
var $$Nat_is_gt = $Nat_is_gt;
var $$printedPick_first = $printedPick_first;
var $$printedPick_best = $printedPick_best;
var $$Nat_is_ge = $Nat_is_ge;
var $$Nat_is_le = $Nat_is_le;
var $$printedNumber = $printedNumber;
var $$printedPick_go = $printedPick_go;
var $$printedMatches_go = $printedMatches_go;
var $$String_trim = $String_trim;
var $$String_reverse = $String_reverse;
var $$String_drop = $String_drop;
var $$String_starts_with = $String_starts_with;
var $$String_take = $String_take;
var $$hlFlush = $hlFlush;
var $$hlPush = $hlPush;
var $$hlScan = $hlScan;
var $$Nat_show_put = $Nat_show_put;
var $$String_order = $String_order;
var $$Char_to_lower = $Char_to_lower;
var $$List_append = $List_append;
var $$String_trim_start = $String_trim_start;
var $$Char_is_upper = $Char_is_upper;
var $$Bool_to_u32 = $Bool_to_u32;
var $$Char_is_space = $Char_is_space;
var $$Char_is_eq = $Char_is_eq;
var pdfpageview_default = {
  rotationStep: run_lib(() => run_loop($rotationStep()), 0),
  rotationNext: run_lib((a0) => run_loop($rotationNext(nat_in(a0))), 1),
  rotationValid: run_lib((a0) => run_loop($rotationValid(nat_in(a0))), 1),
  "rotationNormalize.if": run_lib((a0, a1) => run_loop($rotationNormalize_if(nat_in(a0), a1)), 2),
  rotationNormalize: run_lib((a0) => run_loop($rotationNormalize(nat_in(a0))), 1),
  "printedOffsetLabel.positive": run_lib((a0) => str_out(run_loop($printedOffsetLabel_positive(nat_in(a0)))), 1),
  "printedOffsetLabel.signed": run_lib((a0, a1, a2) => str_out(run_loop($printedOffsetLabel_signed(a0, nat_in(a1), nat_in(a2)))), 3),
  printedOffsetLabel: run_lib((a0, a1) => str_out(run_loop($printedOffsetLabel(a0, nat_in(a1)))), 2),
  "printedLabel.own.if": run_lib((a0, a1, a2, a3) => str_out(run_loop($printedLabel_own_if(str_in(a0), a1, nat_in(a2), a3))), 4),
  "printedLabel.own": run_lib((a0, a1, a2) => str_out(run_loop($printedLabel_own(str_in(a0), a1, nat_in(a2)))), 3),
  "printedLabel.go": run_lib((a0, a1, a2, a3) => str_out(run_loop($printedLabel_go(a0, a1, nat_in(a2), nat_in(a3)))), 4),
  printedLabel: run_lib((a0, a1, a2) => str_out(run_loop($printedLabel(a0, a1, nat_in(a2)))), 3),
  isDigitChar: run_lib((a0) => run_loop($isDigitChar(str_in(a0))), 1),
  "printedDigits.go": run_lib((a0, a1) => run_loop($printedDigits_go(str_in(a0), a1)), 2),
  printedDigits: run_lib((a0) => run_loop($printedDigits(str_in(a0))), 1),
  "printedNumber.parsed": run_lib((a0) => run_loop($printedNumber_parsed(a0)), 1),
  "printedNumber.if": run_lib((a0, a1, a2) => run_loop($printedNumber_if(str_in(a0), a1, a2)), 3),
  printedNumber: run_lib((a0) => run_loop($printedNumber(str_in(a0))), 1),
  "printedMatches.cmp": run_lib((a0, a1, a2) => run_loop($printedMatches_cmp(str_in(a0), str_in(a1), a2)), 3),
  "printedMatches.push": run_lib((a0, a1, a2) => run_loop($printedMatches_push(a0, nat_in(a1), a2)), 3),
  "printedMatches.go": run_lib((a0, a1, a2, a3, a4) => run_loop($printedMatches_go(a0, str_in(a1), a2, nat_in(a3), a4)), 5),
  "printedPick.first.if": run_lib((a0, a1, a2) => run_loop($printedPick_first_if(nat_in(a0), nat_in(a1), a2)), 3),
  "printedPick.first": run_lib((a0, a1) => run_loop($printedPick_first(nat_in(a0), nat_in(a1))), 2),
  "printedPick.best.min.if": run_lib((a0, a1, a2) => run_loop($printedPick_best_min_if(nat_in(a0), nat_in(a1), a2)), 3),
  "printedPick.best.min": run_lib((a0, a1) => run_loop($printedPick_best_min(nat_in(a0), nat_in(a1))), 2),
  "printedPick.best.none": run_lib((a0, a1, a2) => run_loop($printedPick_best_none(nat_in(a0), nat_in(a1), a2)), 3),
  "printedPick.best.if": run_lib((a0, a1, a2, a3) => run_loop($printedPick_best_if(nat_in(a0), nat_in(a1), nat_in(a2), a3)), 4),
  "printedPick.best": run_lib((a0, a1, a2) => run_loop($printedPick_best(nat_in(a0), nat_in(a1), nat_in(a2))), 3),
  "printedPick.fin.if": run_lib((a0, a1, a2) => run_loop($printedPick_fin_if(nat_in(a0), nat_in(a1), a2)), 3),
  "printedPick.fin": run_lib((a0, a1) => run_loop($printedPick_fin(nat_in(a0), nat_in(a1))), 2),
  "printedPick.go": run_lib((a0, a1, a2, a3) => run_loop($printedPick_go(a0, nat_in(a1), nat_in(a2), nat_in(a3))), 4),
  "resolvePrinted.inBounds.if": run_lib((a0, a1, a2) => run_loop($resolvePrinted_inBounds_if(nat_in(a0), nat_in(a1), a2)), 3),
  "resolvePrinted.inBounds": run_lib((a0, a1) => run_loop($resolvePrinted_inBounds(nat_in(a0), nat_in(a1))), 2),
  "resolvePrinted.shift": run_lib((a0, a1, a2, a3) => run_loop($resolvePrinted_shift(a0, nat_in(a1), nat_in(a2), nat_in(a3))), 4),
  "resolvePrinted.byOffset.value": run_lib((a0, a1, a2) => run_loop($resolvePrinted_byOffset_value(a0, nat_in(a1), nat_in(a2))), 3),
  "resolvePrinted.byOffset.parsed": run_lib((a0, a1, a2) => run_loop($resolvePrinted_byOffset_parsed(a0, nat_in(a1), a2)), 3),
  "resolvePrinted.byOffset": run_lib((a0, a1, a2) => run_loop($resolvePrinted_byOffset(a0, str_in(a1), nat_in(a2))), 3),
  "resolvePrinted.folded.matches": run_lib((a0, a1, a2, a3) => run_loop($resolvePrinted_folded_matches(str_in(a0), nat_in(a1), nat_in(a2), a3)), 4),
  "resolvePrinted.folded": run_lib((a0, a1, a2, a3) => run_loop($resolvePrinted_folded(a0, str_in(a1), nat_in(a2), nat_in(a3))), 4),
  "resolvePrinted.own.matches": run_lib((a0, a1, a2, a3, a4) => run_loop($resolvePrinted_own_matches(a0, str_in(a1), nat_in(a2), nat_in(a3), a4)), 5),
  "resolvePrinted.own": run_lib((a0, a1, a2, a3) => run_loop($resolvePrinted_own(a0, str_in(a1), nat_in(a2), nat_in(a3))), 4),
  "resolvePrinted.if": run_lib((a0, a1, a2, a3, a4) => run_loop($resolvePrinted_if(a0, a1, nat_in(a2), nat_in(a3), str_in(a4))), 5),
  "resolvePrinted.empty": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($resolvePrinted_empty(a0, a1, nat_in(a2), nat_in(a3), str_in(a4), a5)), 6),
  resolvePrinted: run_lib((a0, a1, a2, a3, a4) => run_loop($resolvePrinted(a0, a1, nat_in(a2), nat_in(a3), str_in(a4))), 5),
  hlPush: run_lib((a0, a1) => run_loop($hlPush(a0, a1)), 2),
  "hlFlush.if": run_lib((a0, a1, a2) => run_loop($hlFlush_if(str_in(a0), a1, a2)), 3),
  hlFlush: run_lib((a0, a1) => run_loop($hlFlush(str_in(a0), a1)), 2),
  hlScan: run_lib((a0, a1, a2, a3, a4, a5, a6, a7) => run_loop($hlScan(str_in(a0), str_in(a1), str_in(a2), nat_in(a3), str_in(a4), a5, str_in(a6), a7)), 8),
  "hlSegs.go": run_lib((a0, a1) => run_loop($hlSegs_go(a0, a1)), 2),
  "hlSegments.if": run_lib((a0, a1, a2, a3) => run_loop($hlSegments_if(str_in(a0), str_in(a1), str_in(a2), a3)), 4),
  hlSegments: run_lib((a0, a1, a2) => run_loop($hlSegments(str_in(a0), str_in(a1), str_in(a2))), 3)
};
export {
  pdfpageview_default as default
};
