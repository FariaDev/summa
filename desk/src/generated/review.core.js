// GERADO de core/review.bend por `bun core/build.mjs` — não editar à mão.
// core/review.bend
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
function string_contains(s, p) {
  for (let at = 0;at <= s.length; at += char_len(s, at)) {
    if (s.startsWith(p, at)) {
      return true;
    }
  }
  return false;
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
function $msg_mark() {
  return "";
}
function $msg_sep() {
  return "";
}
function $msg_esc() {
  return "";
}
function $msg_charStr(_c_0) {
  return _c_0 + "";
}
function $msg_escapeChar_go(_c_0, _code_0) {
  if (_code_0 == 57344) {
    const _x_0 = $$msg_esc();
    const _x_1 = $$msg_mark();
    return _x_0 + _x_1;
  } else if ((_code_0 & 3) == 0) {
    return $msg_charStr(_c_0);
  } else if (_code_0 == 57346) {
    const _x_2 = $$msg_esc();
    const _x_3 = $$msg_esc();
    return _x_2 + _x_3;
  } else if ((_code_0 & 3) == 2) {
    return $msg_charStr(_c_0);
  } else if (_code_0 == 57345) {
    const _x_4 = $$msg_esc();
    const _x_5 = $$msg_sep();
    return _x_4 + _x_5;
  } else {
    return $msg_charStr(_c_0);
  }
}
function $msg_escapeChar(_c_0) {
  return $msg_escapeChar_go(_c_0, $$Char_to_u32(_c_0));
}
function $msg_escapeGo($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return $String_reverse(_acc_0);
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        const _x_0 = $$String_reverse($$msg_escapeChar(_h_0));
        $0 = _t_0;
        $1 = _x_0 + _acc_0;
        continue;
      }
    }
  }
}
function $msg_escape(_s_0) {
  return $msg_escapeGo(_s_0, "");
}
function $msg_escapeParts(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _parts_0["head"];
    const _t_0 = _parts_0["tail"];
    return { $: "Con", head: $$msg_escape(_h_0), tail: $$msg_escapeParts(_t_0) };
  }
}
function $msg_pack(_parts_0) {
  const _x_0 = $$msg_mark();
  const _x_1 = $$String_join($$msg_escapeParts(_parts_0), $$msg_sep());
  return _x_0 + _x_1;
}
function $msg_msg(_key_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Nil" } });
}
function $msg_msg1(_key_0, _n1_0, _v1_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Nil" } } } });
}
function $msg_msg2(_key_0, _n1_0, _v1_0, _n2_0, _v2_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Nil" } } } } } });
}
function $msg_msg3(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Nil" } } } } } } } });
}
function $msg_msg4(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0, _n4_0, _v4_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Con", head: _n4_0, tail: { $: "Con", head: _v4_0, tail: { $: "Nil" } } } } } } } } } });
}
function $msg_isMsg(_s_0) {
  return $String_starts_with(_s_0, $$msg_mark());
}
function $view_attr(_name_0, _value_0) {
  return { $: "ViewAttr", name: _name_0, value: _value_0 };
}
function $view_classOn(_name_0, _on_0) {
  return { $: "ViewClass", name: _name_0, on: _on_0 };
}
function $view_viewEl(_tag_0, _attrs_0, _kids_0) {
  return { $: "ViewEl", tag: _tag_0, attrs: _attrs_0, kids: _kids_0 };
}
function $view_viewText(_s_0) {
  return { $: "ViewText", text: _s_0 };
}
function $view_viewKey(_tag_0, _key_0, _attrs_0, _kids_0) {
  return $view_viewEl(_tag_0, { $: "Con", head: { $: "ViewAttr", name: "key", value: _key_0 }, tail: _attrs_0 }, _kids_0);
}
function $view_tagOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _tag_0 = _n_0["tag"];
    return _tag_0;
  } else {
    return "";
  }
}
function $view_attrsOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _attrs_0 = _n_0["attrs"];
    return _attrs_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_kidsOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _kids_0 = _n_0["kids"];
    return _kids_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_textOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    return "";
  } else {
    const _text_0 = _n_0["text"];
    return _text_0;
  }
}
function $view_isText(_n_0) {
  if (_n_0.$ === "ViewEl") {
    return false;
  } else {
    return true;
  }
}
function $view_attrGet_choose(_av_0, _rest_0, _same_0) {
  if (_same_0) {
    return { $: "Some", value: _av_0 };
  } else {
    return _rest_0;
  }
}
function $view_attrGet_go(_attrs_0, _name_0) {
  if (_attrs_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _t_0 = _attrs_0["head"];
    const _an_0 = _t_0["name"];
    const _av_0 = _t_0["value"];
    const _t_1 = _attrs_0["tail"];
    return $view_attrGet_choose(_av_0, $$view_attrGet_go(_t_1, _name_0), $$String_eq(_an_0, _name_0));
  }
}
function $view_attrGet(_attrs_0, _name_0) {
  return $view_attrGet_go(_attrs_0, _name_0);
}
function $view_attrWhen(_cond_0, _a_0) {
  if (_cond_0) {
    return { $: "Con", head: _a_0, tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $view_attrConcat(_xs_0, _ys_0) {
  return $List_append(_xs_0, _ys_0);
}
function $view_attrJoin(_xss_0) {
  return $List_concat(_xss_0);
}
function $view_attrId(_value_0) {
  return { $: "ViewAttr", name: "id", value: _value_0 };
}
function $view_attrClass(_value_0) {
  return { $: "ViewAttr", name: "class", value: _value_0 };
}
function $view_attrType(_value_0) {
  return { $: "ViewAttr", name: "type", value: _value_0 };
}
function $view_attrTitle(_value_0) {
  return { $: "ViewAttr", name: "title", value: _value_0 };
}
function $view_attrKey(_value_0) {
  return { $: "ViewAttr", name: "key", value: _value_0 };
}
function $view_attrOn(_event_0, _handler_0) {
  return { $: "ViewAttr", name: "on:" + _event_0, value: _handler_0 };
}
function $view_attrData(_name_0, _value_0) {
  return { $: "ViewAttr", name: "data-" + _name_0, value: _value_0 };
}
function $view_attrAria(_name_0, _value_0) {
  return { $: "ViewAttr", name: "aria-" + _name_0, value: _value_0 };
}
function $view_boolStr(_on_0) {
  if (_on_0) {
    return "true";
  } else {
    return "false";
  }
}
function $view_attrBool(_name_0, _on_0) {
  return { $: "ViewAttr", name: _name_0, value: $$view_boolStr(_on_0) };
}
function $view_classAppend_empty(_acc_0, _name_0, _empty_0) {
  if (_empty_0) {
    return _name_0;
  } else {
    const _x_0 = " " + _name_0;
    return _acc_0 + _x_0;
  }
}
function $view_classAppend(_acc_0, _name_0) {
  return $view_classAppend_empty(_acc_0, _name_0, $$String_is_empty(_acc_0));
}
function $view_classNext_emptyName(_name_0, _acc_0, _emptyName_0) {
  if (_emptyName_0) {
    return _acc_0;
  } else {
    return $view_classAppend(_acc_0, _name_0);
  }
}
function $view_classNext_on(_name_0, _on_0, _acc_0) {
  if (!_on_0) {
    return _acc_0;
  } else {
    return $view_classNext_emptyName(_name_0, _acc_0, $$String_is_empty(_name_0));
  }
}
function $view_classValue_go($0, $1) {
  for (;; ) {
    {
      const _xs_0 = $0;
      const _acc_0 = $1;
      if (_xs_0.$ === "Nil") {
        return _acc_0;
      } else {
        const _t_0 = _xs_0["head"];
        const _name_0 = _t_0["name"];
        const _on_0 = _t_0["on"];
        const _t_1 = _xs_0["tail"];
        $0 = _t_1;
        $1 = $$view_classNext_on(_name_0, _on_0, _acc_0);
        continue;
      }
    }
  }
}
function $view_classValue(_xs_0) {
  return $view_classValue_go(_xs_0, "");
}
function $view_classes(_xs_0) {
  return { $: "ViewAttr", name: "class", value: $$view_classValue(_xs_0) };
}
function $view_viewWhen(_cond_0, _node_0) {
  if (_cond_0) {
    return { $: "Con", head: _node_0, tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $view_viewWhenAll(_cond_0, _nodes_0) {
  if (_cond_0) {
    return _nodes_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_viewConcat(_xs_0, _ys_0) {
  return $List_append(_xs_0, _ys_0);
}
function $view_viewJoin(_xss_0) {
  return $List_concat(_xss_0);
}
function $view_viewMapText(_xs_0) {
  return $view_viewMap_0(_xs_0);
}
function $view_asTextI(_i_0, _s_0) {
  return $view_viewText(_s_0);
}
function $view_viewMapTextI_go(_xs_0, _i_0) {
  return $view_viewMapI_go_0(_xs_0, _i_0);
}
function $view_viewMapTextI(_xs_0) {
  return $view_viewMapTextI_go(_xs_0, 0);
}
function $errorkind_kindTag(_kind_0) {
  if (_kind_0.$ === "KindConcept") {
    return "concept";
  } else if (_kind_0.$ === "KindMethod") {
    return "method";
  } else if (_kind_0.$ === "KindExecution") {
    return "execution";
  } else if (_kind_0.$ === "KindReading") {
    return "reading";
  } else if (_kind_0.$ === "KindRecall") {
    return "recall";
  } else {
    return "none";
  }
}
function $errorkind_kindLabel(_kind_0) {
  if (_kind_0.$ === "KindConcept") {
    return $msg_msg("review.kind.concept");
  } else if (_kind_0.$ === "KindMethod") {
    return $msg_msg("review.kind.method");
  } else if (_kind_0.$ === "KindExecution") {
    return $msg_msg("review.kind.execution");
  } else if (_kind_0.$ === "KindReading") {
    return $msg_msg("review.kind.reading");
  } else if (_kind_0.$ === "KindRecall") {
    return $msg_msg("review.kind.recall");
  } else {
    return $msg_msg("review.kind.none");
  }
}
function $errorkind_kindsOrder() {
  return { $: "Con", head: { $: "KindConcept" }, tail: { $: "Con", head: { $: "KindMethod" }, tail: { $: "Con", head: { $: "KindExecution" }, tail: { $: "Con", head: { $: "KindReading" }, tail: { $: "Con", head: { $: "KindRecall" }, tail: { $: "Con", head: { $: "KindNone" }, tail: { $: "Nil" } } } } } } };
}
function $errorkind_findKind_match(_found_0, _kind_0, _rest_0) {
  if (_found_0) {
    return _kind_0;
  } else {
    return _rest_0;
  }
}
function $errorkind_findKind(_kinds_0, _tag_0) {
  if (_kinds_0.$ === "Nil") {
    return { $: "KindNone" };
  } else {
    const _kind_0 = _kinds_0["head"];
    const _rest_0 = _kinds_0["tail"];
    return $errorkind_findKind_match($$String_eq($$errorkind_kindTag(_kind_0), _tag_0), _kind_0, $$errorkind_findKind(_rest_0, _tag_0));
  }
}
function $errorkind_kindFromTag(_tag_0) {
  return $errorkind_findKind($$errorkind_kindsOrder(), _tag_0);
}
function $errorkind_patternDays() {
  return 14;
}
function $errorkind_inPatternWindow(_today_0, _day_0) {
  const _x_0 = _today_0 < _day_0 ? 0 : _today_0 - _day_0;
  const _x_1 = $$errorkind_patternDays();
  return $Bool_and($$Nat_is_le(_day_0, _today_0), _x_0 < _x_1);
}
function $errorkind_patternKindAt_inside(_inside_0, _kind_0) {
  if (_inside_0) {
    return _kind_0;
  } else {
    return { $: "KindNone" };
  }
}
function $errorkind_patternKindAt(_kind_0, _today_0, _day_0) {
  return $errorkind_patternKindAt_inside($$errorkind_inPatternWindow(_today_0, _day_0), _kind_0);
}
function $errorkind_topKind_choose(_higher_0, _kind_0, _count_0, _previous_0, _best_0, _tied_0) {
  if (_higher_0) {
    return { $: "TopKind", kind: _kind_0, count: _count_0, tied: false };
  } else {
    const _x_0 = $$Nat_is_eq(_count_0, _best_0);
    return { $: "TopKind", kind: _previous_0, count: _best_0, tied: _tied_0 || _x_0 };
  }
}
function $errorkind_topKind_compare(_kind_0, _count_0, _top_0) {
  const _previous_0 = _top_0["kind"];
  const _best_0 = _top_0["count"];
  const _tied_0 = _top_0["tied"];
  return $errorkind_topKind_choose($$Nat_is_gt(_count_0, _best_0), _kind_0, _count_0, _previous_0, _best_0, _tied_0);
}
function $errorkind_topKind_take(_kind_0, _count_0, _top_0) {
  if (_kind_0.$ === "KindNone") {
    return _top_0;
  } else {
    return $errorkind_topKind_compare(_kind_0, _count_0, _top_0);
  }
}
function $errorkind_topKind(_counts_0) {
  if (_counts_0.$ === "Nil") {
    return { $: "TopKind", kind: { $: "KindNone" }, count: 0, tied: false };
  } else {
    const _t_0 = _counts_0["head"];
    const _kind_0 = _t_0["kind"];
    const _count_0 = _t_0["count"];
    const _rest_0 = _counts_0["tail"];
    return $errorkind_topKind_take(_kind_0, _count_0, $$errorkind_topKind(_rest_0));
  }
}
function $errorkind_patternOf_majority(_supported_0, _kind_0, _count_0, _total_0) {
  if (_supported_0) {
    return { $: "Some", value: { $: "ErrorPattern", kind: _kind_0, count: _count_0, total: _total_0 } };
  } else {
    return { $: "None" };
  }
}
function $errorkind_patternOf_top(_top_0, _total_0) {
  const _kind_0 = _top_0["kind"];
  const _count_0 = _top_0["count"];
  const _tied_0 = _top_0["tied"];
  return $errorkind_patternOf_majority($$Bool_and($$Bool_not(_tied_0), $$Nat_is_le(_total_0, nat_chk(_count_0 + _count_0))), _kind_0, _count_0, _total_0);
}
function $errorkind_patternOf_enough(_enough_0, _top_0, _total_0) {
  if (_enough_0) {
    return $errorkind_patternOf_top(_top_0, _total_0);
  } else {
    return { $: "None" };
  }
}
function $errorkind_patternOf(_counts_0, _total_0) {
  return $errorkind_patternOf_enough($$Nat_is_le(6, _total_0), $$errorkind_topKind(_counts_0), _total_0);
}
function $errorkind_patternKey(_kind_0) {
  if (_kind_0.$ === "KindConcept") {
    return "review.pattern.kind.concept";
  } else if (_kind_0.$ === "KindMethod") {
    return "review.pattern.kind.method";
  } else if (_kind_0.$ === "KindExecution") {
    return "review.pattern.kind.execution";
  } else if (_kind_0.$ === "KindReading") {
    return "review.pattern.kind.reading";
  } else if (_kind_0.$ === "KindRecall") {
    return "review.pattern.kind.recall";
  } else {
    return "";
  }
}
function $errorkind_patternText(_pattern_0, _course_0) {
  const _kind_0 = _pattern_0["kind"];
  const _count_0 = _pattern_0["count"];
  const _total_0 = _pattern_0["total"];
  return $msg_pack({ $: "Con", head: "review.pattern", tail: { $: "Con", head: "days", tail: { $: "Con", head: $$Nat_show($$errorkind_patternDays()), tail: { $: "Con", head: "n", tail: { $: "Con", head: $$Nat_show(_count_0), tail: { $: "Con", head: "total", tail: { $: "Con", head: $$Nat_show(_total_0), tail: { $: "Con", head: "course", tail: { $: "Con", head: _course_0, tail: { $: "Con", head: "kind", tail: { $: "Con", head: $$errorkind_patternKey(_kind_0), tail: { $: "Nil" } } } } } } } } } } } });
}
function $reviewschedule_historyCap() {
  return 50;
}
function $reviewschedule_maxIntervalDays() {
  return 365;
}
function $reviewschedule_resultCount() {
  return 4;
}
function $reviewschedule_resultTag(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return "errei";
  } else if (_result_0.$ === "ResultDificil") {
    return "dificil";
  } else if (_result_0.$ === "ResultBom") {
    return "bom";
  } else {
    return "facil";
  }
}
function $reviewschedule_resultLabel(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.result.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg("review.result.hard");
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg("review.result.good");
  } else {
    return $msg_msg("review.result.easy");
  }
}
function $reviewschedule_resultsOrder() {
  return { $: "Con", head: { $: "ResultErrei" }, tail: { $: "Con", head: { $: "ResultDificil" }, tail: { $: "Con", head: { $: "ResultBom" }, tail: { $: "Con", head: { $: "ResultFacil" }, tail: { $: "Nil" } } } } };
}
function $reviewschedule_tagMatches(_result_0, _tag_0) {
  return $String_eq($$reviewschedule_resultTag(_result_0), _tag_0);
}
function $reviewschedule_firstInterval(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return 1;
  } else if (_result_0.$ === "ResultDificil") {
    return 1;
  } else if (_result_0.$ === "ResultBom") {
    return 1;
  } else {
    return 3;
  }
}
function $reviewschedule_growInterval(_prev_0, _result_0) {
  if (_result_0.$ === "ResultErrei") {
    return 1;
  } else if (_result_0.$ === "ResultDificil") {
    const _x_0 = $$Nat_div(nat_chk(_prev_0 * 6), 5);
    const _x_1 = $$reviewschedule_maxIntervalDays();
    return _x_0 < _x_1 ? _x_0 : _x_1;
  } else if (_result_0.$ === "ResultBom") {
    const _x_2 = $$Nat_div(nat_chk(_prev_0 * 5), 2);
    const _x_3 = $$reviewschedule_maxIntervalDays();
    return _x_2 < _x_3 ? _x_2 : _x_3;
  } else {
    const _x_4 = $$Nat_div(nat_chk(_prev_0 * 7), 2);
    const _x_5 = $$reviewschedule_maxIntervalDays();
    return _x_4 < _x_5 ? _x_4 : _x_5;
  }
}
function $reviewschedule_intervalZero(_prev_0, _result_0, _zero_0) {
  if (_zero_0) {
    return $reviewschedule_firstInterval(_result_0);
  } else {
    return $reviewschedule_growInterval(_prev_0, _result_0);
  }
}
function $reviewschedule_nextInterval(_prev_0, _result_0) {
  return $reviewschedule_intervalZero(_prev_0, _result_0, $$Nat_is_eq(_prev_0, 0));
}
function $reviewschedule_nextDue(_today_0, _prev_0, _result_0) {
  const _x_0 = $$reviewschedule_nextInterval(_prev_0, _result_0);
  return nat_chk(_today_0 + _x_0);
}
function $reviewschedule_isDue(_due_0, _today_0) {
  return $Nat_is_le(_due_0, _today_0);
}
function $reviewschedule_intervalLabel(_days_0) {
  return $msg_msg1("review.interval", "count", $$Nat_show(_days_0));
}
function $reviewschedule_returnLabel_if(_days_0, _tomorrow_0) {
  if (_tomorrow_0) {
    return $msg_msg("review.when.tomorrow");
  } else {
    return $msg_msg1("review.when.inDays", "count", $$Nat_show(_days_0));
  }
}
function $reviewschedule_returnLabel(_days_0) {
  return $reviewschedule_returnLabel_if(_days_0, $$Nat_is_le(_days_0, 1));
}
function $reviewschedule_returnsLabel_if(_days_0, _tomorrow_0) {
  if (_tomorrow_0) {
    return $msg_msg("review.returns.tomorrow");
  } else {
    return $msg_msg1("review.returns.inDays", "count", $$Nat_show(_days_0));
  }
}
function $reviewschedule_returnsLabel(_days_0) {
  return $reviewschedule_returnsLabel_if(_days_0, $$Nat_is_le(_days_0, 1));
}
function $reviewschedule_nextReps(_reps_0, _result_0) {
  if (_result_0.$ === "ResultErrei") {
    return 0;
  } else if (_result_0.$ === "ResultDificil") {
    return nat_chk(_reps_0 + 1);
  } else if (_result_0.$ === "ResultBom") {
    return nat_chk(_reps_0 + 1);
  } else {
    return nat_chk(_reps_0 + 1);
  }
}
function $reviewschedule_nextLapses(_lapses_0, _result_0) {
  if (_result_0.$ === "ResultErrei") {
    return nat_chk(_lapses_0 + 1);
  } else if (_result_0.$ === "ResultDificil") {
    return _lapses_0;
  } else if (_result_0.$ === "ResultBom") {
    return _lapses_0;
  } else {
    return _lapses_0;
  }
}
function $reviewschedule_stateAfter(_today_0, _state_0, _result_0) {
  const _interval_0 = _state_0["interval"];
  const _reps_0 = _state_0["reps"];
  const _lapses_0 = _state_0["lapses"];
  return { $: "ScheduleState", interval: $$reviewschedule_nextInterval(_interval_0, _result_0), reps: $$reviewschedule_nextReps(_reps_0, _result_0), lapses: $$reviewschedule_nextLapses(_lapses_0, _result_0), due: $$reviewschedule_nextDue(_today_0, _interval_0, _result_0) };
}
function $reviewschedule_migratedState(_today_0) {
  return { $: "ScheduleState", interval: 0, reps: 0, lapses: 0, due: _today_0 };
}
function $reviewschedule_resultKind(_result_0, _kind_0) {
  if (_result_0.$ === "ResultErrei") {
    return _kind_0;
  } else if (_result_0.$ === "ResultDificil") {
    return { $: "KindNone" };
  } else if (_result_0.$ === "ResultBom") {
    return { $: "KindNone" };
  } else {
    return { $: "KindNone" };
  }
}
function $reviewschedule_pushHistory(_history_0, _day_0, _result_0, _kind_0) {
  return $List_take({ $: "Con", head: { $: "ReviewLog", day: _day_0, result: _result_0, kind: $$reviewschedule_resultKind(_result_0, _kind_0) }, tail: _history_0 }, $$reviewschedule_historyCap());
}
function $reviewschedule_amendKind_head(_log_0, _kind_0) {
  const _day_0 = _log_0["day"];
  const _t_0 = _log_0["result"];
  if (_t_0.$ === "ResultErrei") {
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultErrei" }, kind: _kind_0 };
  } else if (_t_0.$ === "ResultDificil") {
    const __1 = _log_0["kind"];
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultDificil" }, kind: __1 };
  } else if (_t_0.$ === "ResultBom") {
    const __2 = _log_0["kind"];
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultBom" }, kind: __2 };
  } else {
    const __3 = _log_0["kind"];
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultFacil" }, kind: __3 };
  }
}
function $reviewschedule_amendKind(_history_0, _kind_0) {
  if (_history_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _log_0 = _history_0["head"];
    const _rest_0 = _history_0["tail"];
    return { $: "Con", head: $$reviewschedule_amendKind_head(_log_0, _kind_0), tail: _rest_0 };
  }
}
function $reviewschedule_keyExercise(_exercise_0, _empty_0) {
  if (_empty_0) {
    return { $: "Nil" };
  } else {
    return { $: "Con", head: _exercise_0, tail: { $: "Nil" } };
  }
}
function $reviewschedule_keyParts(_question_0, _name_0, _page_0, _path_0, _exercise_0) {
  return { $: "Con", head: $$String_trim(_question_0), tail: { $: "Con", head: $$String_trim(_name_0), tail: { $: "Con", head: $$Nat_show(_page_0), tail: { $: "Con", head: $$String_trim(_path_0), tail: $$reviewschedule_keyExercise(_exercise_0, $$String_is_empty(_exercise_0)) } } } };
}
function $reviewschedule_legacyKeySource(_question_0, _name_0, _page_0, _path_0, _exercise_0) {
  return $String_join($$reviewschedule_keyParts(_question_0, _name_0, _page_0, _path_0, _exercise_0), "|");
}
function $reviewschedule_keyHasPipe(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return false;
  } else {
    const _head_0 = _parts_0["head"];
    const _tail_0 = _parts_0["tail"];
    const _x_0 = string_contains(_head_0, "|");
    const _x_1 = $$reviewschedule_keyHasPipe(_tail_0);
    return _x_0 || _x_1;
  }
}
function $reviewschedule_escapeKeyChar(_part_0, _char_0, _replacement_0) {
  return $String_join($$String_split(_part_0, _char_0), _replacement_0);
}
function $reviewschedule_escapeKeyPart(_part_0) {
  return $reviewschedule_escapeKeyChar($$reviewschedule_escapeKeyChar($$reviewschedule_escapeKeyChar(_part_0, "%", "%25"), ":", "%3A"), "|", "%7C");
}
function $reviewschedule_escapeKeyParts(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _head_0 = _parts_0["head"];
    const _tail_0 = _parts_0["tail"];
    return { $: "Con", head: $$reviewschedule_escapeKeyPart(_head_0), tail: $$reviewschedule_escapeKeyParts(_tail_0) };
  }
}
function $reviewschedule_keySource_join(_parts_0, _hasPipe_0) {
  if (_hasPipe_0) {
    return $String_join($$reviewschedule_escapeKeyParts(_parts_0), ":");
  } else {
    return $String_join(_parts_0, "|");
  }
}
function $reviewschedule_keySource(_question_0, _name_0, _page_0, _path_0, _exercise_0) {
  const _parts_0 = $$reviewschedule_keyParts(_question_0, _name_0, _page_0, _path_0, _exercise_0);
  return $reviewschedule_keySource_join(_parts_0, $$reviewschedule_keyHasPipe(_parts_0));
}
function $reviewschedule_sameId(_a_0, _b_0) {
  return $String_eq(_a_0, _b_0);
}
function $reviewschedule_refState_lib(_inLibrary_0) {
  if (_inLibrary_0) {
    return { $: "RefOk" };
  } else {
    return { $: "RefOutside" };
  }
}
function $reviewschedule_refState_missing(_missing_0, _inLibrary_0) {
  if (_missing_0) {
    return { $: "RefMissing" };
  } else {
    return $reviewschedule_refState_lib(_inLibrary_0);
  }
}
function $reviewschedule_refState(_hasPath_0, _missing_0, _inLibrary_0) {
  if (!_hasPath_0) {
    return { $: "RefOk" };
  } else {
    return $reviewschedule_refState_missing(_missing_0, _inLibrary_0);
  }
}
function $reviewschedule_refNote(_state_0) {
  if (_state_0.$ === "RefOk") {
    return "";
  } else if (_state_0.$ === "RefMissing") {
    return $msg_msg("review.refNote.missing");
  } else {
    return $msg_msg("review.refNote.outside");
  }
}
function $reviewschedule_explainFirst(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.explain.first.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg("review.explain.first.hard");
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg("review.explain.first.good");
  } else {
    return $msg_msg("review.explain.first.easy");
  }
}
function $reviewschedule_explainGrow(_result_0, _next_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.explain.grow.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg1("review.explain.grow.hard", "count", $$Nat_show(_next_0));
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg1("review.explain.grow.good", "count", $$Nat_show(_next_0));
  } else {
    return $msg_msg1("review.explain.grow.easy", "count", $$Nat_show(_next_0));
  }
}
function $reviewschedule_explainFrom(_prev_0, _result_0, _next_0, _first_0) {
  if (_first_0) {
    return $reviewschedule_explainFirst(_result_0);
  } else {
    return $reviewschedule_explainGrow(_result_0, _next_0);
  }
}
function $reviewschedule_explain(_prev_0, _result_0) {
  return $reviewschedule_explainFrom(_prev_0, _result_0, $$reviewschedule_nextInterval(_prev_0, _result_0), $$Nat_is_eq(_prev_0, 0));
}
function $reviewschedule_dayDiff(_due_0, _today_0) {
  return _due_0 < _today_0 ? 0 : _due_0 - _today_0;
}
function $reviewschedule_nextLabel_tomorrow(_due_0, _today_0, _tomorrow_0) {
  if (_tomorrow_0) {
    return $msg_msg("review.when.tomorrow");
  } else {
    return $msg_msg1("review.when.inDays", "count", $$Nat_show($$reviewschedule_dayDiff(_due_0, _today_0)));
  }
}
function $reviewschedule_nextLabel_due(_due_0, _today_0, _now_0) {
  if (_now_0) {
    return $msg_msg("review.when.today");
  } else {
    return $reviewschedule_nextLabel_tomorrow(_due_0, _today_0, $$Nat_is_eq($$reviewschedule_dayDiff(_due_0, _today_0), 1));
  }
}
function $reviewschedule_nextLabel(_due_0, _today_0) {
  return $reviewschedule_nextLabel_due(_due_0, _today_0, $$Nat_is_le(_due_0, _today_0));
}
function $reviewschedule_reviewTodayTitle() {
  return $msg_msg("review.today.title");
}
function $reviewschedule_filterLabel() {
  return $msg_msg("review.filter");
}
function $reviewschedule_allCoursesLabel() {
  return $msg_msg("common.allCourses");
}
function $reviewschedule_dueCount_some(_n_0) {
  return $msg_msg1("review.dueCount", "count", $$Nat_show(_n_0));
}
function $reviewschedule_dueCount_zero(_n_0, _zero_0) {
  if (_zero_0) {
    return $msg_msg("review.dueCount.none");
  } else {
    return $reviewschedule_dueCount_some(_n_0);
  }
}
function $reviewschedule_dueCount(_n_0) {
  return $reviewschedule_dueCount_zero(_n_0, $$Nat_is_eq(_n_0, 0));
}
function $reviewschedule_noDueText() {
  return $msg_msg("review.noDue");
}
function $reviewschedule_historyTitle() {
  return $msg_msg("review.history.title");
}
function $reviewschedule_historyEmpty() {
  return $msg_msg("review.history.empty");
}
function $reviewschedule_nextReviewPrefix() {
  return $msg_msg("review.next.prefix");
}
function $reviewschedule_notInNotebook() {
  return $msg_msg("review.notInNotebook");
}
function $reviewschedule_gradeNote(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.gradeNote.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg("review.gradeNote.hard");
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg("review.gradeNote.good");
  } else {
    return $msg_msg("review.gradeNote.easy");
  }
}
function $fold_charStr(_c_0) {
  return _c_0 + "";
}
function $fold_asciiUpper(_code_0) {
  return $Bool_and(_code_0 >= 65, _code_0 <= 90);
}
function $fold_foldChar_ascii(_code_0) {
  return $fold_charStr($$Char_from_u32(_code_0 + 32 >>> 0));
}
function $fold_foldChar_latin(_c_0, _code_0) {
  if (_code_0 == 192) {
    return "à";
  } else if (_code_0 == 1216) {
    return "ӏ";
  } else if ((_code_0 & 127) == 64) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1024) {
    return "ѐ";
  } else if ((_code_0 & 255) == 0) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1152) {
    return "ҁ";
  } else if ((_code_0 & 255) == 128) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 224) {
    return "à";
  } else if (_code_0 == 1248) {
    return "ӡ";
  } else if ((_code_0 & 511) == 224) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 992) {
    return "ϡ";
  } else if ((_code_0 & 511) == 480) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1120) {
    return "ѡ";
  } else if ((_code_0 & 255) == 96) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1184) {
    return "ҡ";
  } else if ((_code_0 & 127) == 32) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 208) {
    return "ð";
  } else if (_code_0 == 1232) {
    return "ӑ";
  } else if ((_code_0 & 255) == 208) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1104) {
    return "ѐ";
  } else if ((_code_0 & 255) == 80) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 912) {
    return "ΐ";
  } else if (_code_0 == 1168) {
    return "ґ";
  } else if ((_code_0 & 127) == 16) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 880) {
    return "ͱ";
  } else if ((_code_0 & 511) == 368) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1136) {
    return "ѱ";
  } else if ((_code_0 & 511) == 112) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1264) {
    return "ӱ";
  } else if ((_code_0 & 255) == 240) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 944) {
    return "ΰ";
  } else if (_code_0 == 1200) {
    return "ұ";
  } else if ((_code_0 & 127) == 48) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 200) {
    return "è";
  } else if ((_code_0 & 127) == 72) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 904) {
    return "έ";
  } else if ((_code_0 & 255) == 136) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1032) {
    return "ј";
  } else if ((_code_0 & 255) == 8) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 232) {
    return "è";
  } else if (_code_0 == 1256) {
    return "ө";
  } else if ((_code_0 & 511) == 232) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1000) {
    return "ϩ";
  } else if ((_code_0 & 511) == 488) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1128) {
    return "ѩ";
  } else if ((_code_0 & 255) == 104) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1192) {
    return "ҩ";
  } else if ((_code_0 & 127) == 40) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 216) {
    return "ø";
  } else if (_code_0 == 1240) {
    return "ә";
  } else if (_code_0 == 984) {
    return "ϙ";
  } else if ((_code_0 & 127) == 88) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1176) {
    return "ҙ";
  } else if ((_code_0 & 127) == 24) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1144) {
    return "ѹ";
  } else if ((_code_0 & 255) == 120) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1272) {
    return "ӹ";
  } else if ((_code_0 & 255) == 248) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1208) {
    return "ҹ";
  } else if ((_code_0 & 127) == 56) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 196) {
    return "ä";
  } else if ((_code_0 & 127) == 68) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1028) {
    return "є";
  } else if ((_code_0 & 127) == 4) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 228) {
    return "ä";
  } else if (_code_0 == 1252) {
    return "ӥ";
  } else if ((_code_0 & 511) == 228) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 996) {
    return "ϥ";
  } else if ((_code_0 & 511) == 484) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1124) {
    return "ѥ";
  } else if ((_code_0 & 255) == 100) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1188) {
    return "ҥ";
  } else if ((_code_0 & 127) == 36) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 212) {
    return "ô";
  } else if (_code_0 == 1236) {
    return "ӕ";
  } else if ((_code_0 & 127) == 84) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1172) {
    return "ҕ";
  } else if ((_code_0 & 127) == 20) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 244) {
    return "ô";
  } else if (_code_0 == 1268) {
    return "ӵ";
  } else if ((_code_0 & 511) == 244) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1012) {
    return "θ";
  } else if ((_code_0 & 511) == 500) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1140) {
    return "ѵ";
  } else if ((_code_0 & 255) == 116) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1204) {
    return "ҵ";
  } else if ((_code_0 & 127) == 52) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 204) {
    return "ì";
  } else if (_code_0 == 972) {
    return "ό";
  } else if ((_code_0 & 127) == 76) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 908) {
    return "ό";
  } else if ((_code_0 & 511) == 396) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1164) {
    return "ҍ";
  } else if ((_code_0 & 511) == 140) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1036) {
    return "ќ";
  } else if ((_code_0 & 255) == 12) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 236) {
    return "ì";
  } else if (_code_0 == 1260) {
    return "ӭ";
  } else if ((_code_0 & 511) == 236) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1004) {
    return "ϭ";
  } else if ((_code_0 & 511) == 492) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1132) {
    return "ѭ";
  } else if ((_code_0 & 255) == 108) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 940) {
    return "ά";
  } else if (_code_0 == 1196) {
    return "ҭ";
  } else if ((_code_0 & 127) == 44) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 220) {
    return "ü";
  } else if (_code_0 == 1244) {
    return "ӝ";
  } else if ((_code_0 & 511) == 220) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 988) {
    return "ϝ";
  } else if ((_code_0 & 511) == 476) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1116) {
    return "ќ";
  } else if ((_code_0 & 255) == 92) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1180) {
    return "ҝ";
  } else if ((_code_0 & 127) == 28) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 252) {
    return "ü";
  } else if (_code_0 == 1276) {
    return "ӽ";
  } else if ((_code_0 & 255) == 252) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1148) {
    return "ѽ";
  } else if ((_code_0 & 255) == 124) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1212) {
    return "ҽ";
  } else if ((_code_0 & 127) == 60) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 194) {
    return "â";
  } else if (_code_0 == 1218) {
    return "ӂ";
  } else if (_code_0 == 962) {
    return "σ";
  } else if ((_code_0 & 127) == 66) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1026) {
    return "ђ";
  } else if ((_code_0 & 127) == 2) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 226) {
    return "â";
  } else if (_code_0 == 1250) {
    return "ӣ";
  } else if ((_code_0 & 511) == 226) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 994) {
    return "ϣ";
  } else if ((_code_0 & 511) == 482) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1122) {
    return "ѣ";
  } else if ((_code_0 & 255) == 98) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1186) {
    return "ң";
  } else if ((_code_0 & 127) == 34) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 210) {
    return "ò";
  } else if (_code_0 == 1234) {
    return "ӓ";
  } else if ((_code_0 & 127) == 82) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1170) {
    return "ғ";
  } else if ((_code_0 & 127) == 18) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 242) {
    return "ò";
  } else if (_code_0 == 1266) {
    return "ӳ";
  } else if ((_code_0 & 255) == 242) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 882) {
    return "ͳ";
  } else if ((_code_0 & 511) == 370) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1138) {
    return "ѳ";
  } else if ((_code_0 & 511) == 114) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1202) {
    return "ҳ";
  } else if ((_code_0 & 127) == 50) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 202) {
    return "ê";
  } else if (_code_0 == 970) {
    return "ϊ";
  } else if ((_code_0 & 127) == 74) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 906) {
    return "ί";
  } else if ((_code_0 & 511) == 394) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1162) {
    return "ҋ";
  } else if ((_code_0 & 511) == 138) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1034) {
    return "њ";
  } else if ((_code_0 & 255) == 10) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 234) {
    return "ê";
  } else if (_code_0 == 1258) {
    return "ӫ";
  } else if ((_code_0 & 511) == 234) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1002) {
    return "ϫ";
  } else if ((_code_0 & 511) == 490) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1130) {
    return "ѫ";
  } else if ((_code_0 & 255) == 106) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 938) {
    return "ϊ";
  } else if (_code_0 == 1194) {
    return "ҫ";
  } else if ((_code_0 & 127) == 42) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 218) {
    return "ú";
  } else if (_code_0 == 1242) {
    return "ӛ";
  } else if (_code_0 == 986) {
    return "ϛ";
  } else if ((_code_0 & 127) == 90) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1178) {
    return "қ";
  } else if ((_code_0 & 127) == 26) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 250) {
    return "ú";
  } else if (_code_0 == 1274) {
    return "ӻ";
  } else if ((_code_0 & 511) == 250) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1018) {
    return "ϻ";
  } else if ((_code_0 & 511) == 506) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1146) {
    return "ѻ";
  } else if ((_code_0 & 255) == 122) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1210) {
    return "һ";
  } else if ((_code_0 & 127) == 58) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 198) {
    return "æ";
  } else if ((_code_0 & 127) == 70) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 902) {
    return "ά";
  } else if ((_code_0 & 255) == 134) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1030) {
    return "і";
  } else if ((_code_0 & 255) == 6) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 998) {
    return "ϧ";
  } else if ((_code_0 & 511) == 486) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1254) {
    return "ӧ";
  } else if ((_code_0 & 511) == 230) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1126) {
    return "ѧ";
  } else if ((_code_0 & 255) == 102) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1190) {
    return "ҧ";
  } else if ((_code_0 & 127) == 38) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 214) {
    return "ö";
  } else if (_code_0 == 1238) {
    return "ӗ";
  } else if ((_code_0 & 127) == 86) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1174) {
    return "җ";
  } else if ((_code_0 & 127) == 22) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 246) {
    return "ö";
  } else if (_code_0 == 1270) {
    return "ӷ";
  } else if ((_code_0 & 255) == 246) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 886) {
    return "ͷ";
  } else if ((_code_0 & 511) == 374) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1142) {
    return "ѷ";
  } else if ((_code_0 & 511) == 118) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1206) {
    return "ҷ";
  } else if ((_code_0 & 127) == 54) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 206) {
    return "î";
  } else if (_code_0 == 974) {
    return "ώ";
  } else if ((_code_0 & 127) == 78) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 910) {
    return "ύ";
  } else if ((_code_0 & 511) == 398) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1166) {
    return "ҏ";
  } else if ((_code_0 & 511) == 142) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1038) {
    return "ў";
  } else if ((_code_0 & 255) == 14) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 238) {
    return "î";
  } else if (_code_0 == 1262) {
    return "ӯ";
  } else if ((_code_0 & 511) == 238) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1006) {
    return "ϯ";
  } else if ((_code_0 & 511) == 494) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1134) {
    return "ѯ";
  } else if ((_code_0 & 255) == 110) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 942) {
    return "ή";
  } else if (_code_0 == 1198) {
    return "ү";
  } else if ((_code_0 & 127) == 46) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 222) {
    return "þ";
  } else if (_code_0 == 1246) {
    return "ӟ";
  } else if ((_code_0 & 511) == 222) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 990) {
    return "ϟ";
  } else if ((_code_0 & 511) == 478) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1118) {
    return "ў";
  } else if ((_code_0 & 255) == 94) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1182) {
    return "ҟ";
  } else if ((_code_0 & 127) == 30) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1022) {
    return "ͼ";
  } else if ((_code_0 & 511) == 510) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1278) {
    return "ӿ";
  } else if ((_code_0 & 511) == 254) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1150) {
    return "ѿ";
  } else if ((_code_0 & 255) == 126) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1214) {
    return "ҿ";
  } else if ((_code_0 & 127) == 62) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 193) {
    return "á";
  } else if (_code_0 == 1217) {
    return "ӂ";
  } else if ((_code_0 & 127) == 65) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1025) {
    return "ё";
  } else if ((_code_0 & 127) == 1) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 225) {
    return "á";
  } else if ((_code_0 & 63) == 33) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 209) {
    return "ñ";
  } else if (_code_0 == 1233) {
    return "ӑ";
  } else if (_code_0 == 1105) {
    return "ё";
  } else if ((_code_0 & 63) == 17) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 241) {
    return "ñ";
  } else if (_code_0 == 1265) {
    return "ӱ";
  } else if ((_code_0 & 63) == 49) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 201) {
    return "é";
  } else if (_code_0 == 1225) {
    return "ӊ";
  } else if ((_code_0 & 127) == 73) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 905) {
    return "ή";
  } else if ((_code_0 & 255) == 137) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1033) {
    return "љ";
  } else if ((_code_0 & 255) == 9) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 233) {
    return "é";
  } else if ((_code_0 & 63) == 41) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 217) {
    return "ù";
  } else if ((_code_0 & 127) == 89) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1049) {
    return "й";
  } else if ((_code_0 & 127) == 25) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 249) {
    return "ù";
  } else if (_code_0 == 1273) {
    return "ӹ";
  } else if (_code_0 == 1017) {
    return "ϲ";
  } else if ((_code_0 & 127) == 121) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1081) {
    return "й";
  } else if ((_code_0 & 127) == 57) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 197) {
    return "å";
  } else if (_code_0 == 1221) {
    return "ӆ";
  } else if ((_code_0 & 127) == 69) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1029) {
    return "ѕ";
  } else if ((_code_0 & 127) == 5) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 229) {
    return "å";
  } else if (_code_0 == 1253) {
    return "ӥ";
  } else if ((_code_0 & 63) == 37) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 213) {
    return "õ";
  } else if ((_code_0 & 63) == 21) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 245) {
    return "õ";
  } else if (_code_0 == 1269) {
    return "ӵ";
  } else if ((_code_0 & 63) == 53) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 205) {
    return "í";
  } else if (_code_0 == 1229) {
    return "ӎ";
  } else if (_code_0 == 973) {
    return "ύ";
  } else if ((_code_0 & 127) == 77) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1037) {
    return "ѝ";
  } else if ((_code_0 & 127) == 13) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 237) {
    return "í";
  } else if (_code_0 == 1261) {
    return "ӭ";
  } else if ((_code_0 & 127) == 109) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 941) {
    return "έ";
  } else if ((_code_0 & 127) == 45) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 221) {
    return "ý";
  } else if (_code_0 == 1245) {
    return "ӝ";
  } else if (_code_0 == 1117) {
    return "ѝ";
  } else if ((_code_0 & 63) == 29) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 253) {
    return "ý";
  } else if (_code_0 == 1021) {
    return "ͻ";
  } else if ((_code_0 & 63) == 61) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 195) {
    return "ã";
  } else if (_code_0 == 1219) {
    return "ӄ";
  } else if ((_code_0 & 127) == 67) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1027) {
    return "ѓ";
  } else if ((_code_0 & 127) == 3) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 227) {
    return "ã";
  } else if (_code_0 == 1251) {
    return "ӣ";
  } else if ((_code_0 & 63) == 35) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 211) {
    return "ó";
  } else if (_code_0 == 1235) {
    return "ӓ";
  } else if (_code_0 == 1107) {
    return "ѓ";
  } else if ((_code_0 & 63) == 19) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 243) {
    return "ó";
  } else if (_code_0 == 1267) {
    return "ӳ";
  } else if ((_code_0 & 63) == 51) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 203) {
    return "ë";
  } else if (_code_0 == 1227) {
    return "ӌ";
  } else if (_code_0 == 971) {
    return "ϋ";
  } else if ((_code_0 & 127) == 75) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1035) {
    return "ћ";
  } else if ((_code_0 & 127) == 11) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 235) {
    return "ë";
  } else if (_code_0 == 1259) {
    return "ӫ";
  } else if ((_code_0 & 127) == 107) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 939) {
    return "ϋ";
  } else if ((_code_0 & 127) == 43) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 219) {
    return "û";
  } else if (_code_0 == 1243) {
    return "ӛ";
  } else if ((_code_0 & 63) == 27) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 251) {
    return "û";
  } else if ((_code_0 & 63) == 59) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 199) {
    return "ç";
  } else if (_code_0 == 1223) {
    return "ӈ";
  } else if ((_code_0 & 127) == 71) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1031) {
    return "ї";
  } else if ((_code_0 & 127) == 7) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 231) {
    return "ç";
  } else if (_code_0 == 1255) {
    return "ӧ";
  } else if ((_code_0 & 63) == 39) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1015) {
    return "ϸ";
  } else if (_code_0 == 1143) {
    return "ѷ";
  } else if ((_code_0 & 63) == 55) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1111) {
    return "ї";
  } else if (_code_0 == 1239) {
    return "ӗ";
  } else if ((_code_0 & 63) == 23) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 207) {
    return "ï";
  } else if (_code_0 == 975) {
    return "ϗ";
  } else if ((_code_0 & 127) == 79) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 911) {
    return "ώ";
  } else if ((_code_0 & 255) == 143) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1039) {
    return "џ";
  } else if ((_code_0 & 255) == 15) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 239) {
    return "ï";
  } else if (_code_0 == 1263) {
    return "ӯ";
  } else if ((_code_0 & 127) == 111) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 943) {
    return "ί";
  } else if ((_code_0 & 127) == 47) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 255) {
    return "ÿ";
  } else if (_code_0 == 1023) {
    return "ͽ";
  } else if (_code_0 == 895) {
    return "ϳ";
  } else if ((_code_0 & 63) == 63) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1247) {
    return "ӟ";
  } else {
    return $fold_charStr(_c_0);
  }
}
function $fold_foldChar_greekUpper(_code_0) {
  const _x_0 = $$Bool_and(_code_0 >= 913, _code_0 <= 929);
  const _x_1 = $$Bool_and(_code_0 >= 931, _code_0 <= 937);
  return _x_0 || _x_1;
}
function $fold_foldChar_cyrillicUpper(_code_0) {
  const _x_0 = $$Bool_and(_code_0 >= 1040, _code_0 <= 1048);
  const _x_1 = $$Bool_and(_code_0 >= 1050, _code_0 <= 1071);
  return _x_0 || _x_1;
}
function $fold_foldChar_cyrillic(_c_0, _code_0, _upper_0) {
  if (_upper_0) {
    return $fold_charStr($$Char_from_u32(_code_0 + 32 >>> 0));
  } else {
    return $fold_foldChar_latin(_c_0, _code_0);
  }
}
function $fold_foldChar_greek(_c_0, _code_0, _upper_0) {
  if (_upper_0) {
    return $fold_charStr($$Char_from_u32(_code_0 + 32 >>> 0));
  } else {
    return $fold_foldChar_cyrillic(_c_0, _code_0, $$fold_foldChar_cyrillicUpper(_code_0));
  }
}
function $fold_foldChar_if(_c_0, _code_0, _upper_0) {
  if (_upper_0) {
    return $fold_foldChar_ascii(_code_0);
  } else {
    return $fold_foldChar_greek(_c_0, _code_0, $$fold_foldChar_greekUpper(_code_0));
  }
}
function $fold_foldChar_go(_c_0, _code_0) {
  return $fold_foldChar_if(_c_0, _code_0, $$fold_asciiUpper(_code_0));
}
function $fold_foldChar(_c_0) {
  return $fold_foldChar_go(_c_0, $$Char_to_u32(_c_0));
}
function $fold_normalize(_s_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    const _x_0 = $$fold_foldChar(_h_0);
    const _x_1 = $$fold_normalize(_t_0);
    return _x_0 + _x_1;
  }
}
function $fold_matchesAny_hit(_n_0, _needle_0) {
  return $Bool_and($$Bool_not($$String_is_empty(_needle_0)), string_contains(_n_0, _needle_0));
}
function $fold_matchesAny_any(_n_0, _needles_0) {
  if (_needles_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _needles_0["head"];
    const _t_0 = _needles_0["tail"];
    const _x_0 = $$fold_matchesAny_hit(_n_0, $$fold_normalize(_h_0));
    const _x_1 = $$fold_matchesAny_any(_n_0, _t_0);
    return _x_0 || _x_1;
  }
}
function $fold_matchesAny(_name_0, _needles_0) {
  return $fold_matchesAny_any($$fold_normalize(_name_0), _needles_0);
}
function $fold_ehBranco_faixa(_code_0, _lo_0, _hi_0) {
  return $Bool_and(_code_0 >= _lo_0, _code_0 <= _hi_0);
}
function $fold_ehBranco_contiguos(_code_0) {
  const _x_0 = $$fold_ehBranco_faixa(_code_0, 9, 13);
  const _x_1 = $$fold_ehBranco_faixa(_code_0, 8192, 8202);
  return _x_0 || _x_1;
}
function $fold_ehBranco(_c_0) {
  const _u_0 = $$Char_to_u32(_c_0);
  const _x_0 = _u_0 === 32;
  const _x_1 = _u_0 === 160;
  const _x_2 = _u_0 === 5760;
  const _x_3 = _u_0 === 8232;
  const _x_4 = _u_0 === 8233;
  const _x_5 = _u_0 === 8239;
  const _x_6 = _u_0 === 12288;
  const _x_7 = _u_0 === 65279;
  const _x_8 = _u_0 === 8287;
  const _x_9 = _x_6 || _x_7;
  const _x_10 = _x_4 || _x_5;
  const _x_11 = _x_8 || _x_9;
  const _x_12 = _x_2 || _x_3;
  const _x_13 = _x_10 || _x_11;
  const _x_14 = _x_0 || _x_1;
  const _x_15 = _x_12 || _x_13;
  const _x_16 = $$fold_ehBranco_contiguos(_u_0);
  const _x_17 = _x_14 || _x_15;
  return _x_16 || _x_17;
}
function $fold_soBrancos(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $Bool_and($$fold_ehBranco(_h_0), $$fold_soBrancos(_t_0));
  }
}
function $maxQuestion() {
  return 400;
}
function $maxAttempt() {
  return 400;
}
function $maxDifficulty() {
  return 240;
}
function $maxName() {
  return 60;
}
function $maxPath() {
  return 1024;
}
function $maxItems() {
  return 200;
}
function $cutReview_if(_text_0, _limit_0, _over_0) {
  if (!_over_0) {
    return _text_0;
  } else {
    return $String_take(_text_0, _limit_0);
  }
}
function $cutReview(_text_0, _limit_0) {
  return $cutReview_if(_text_0, _limit_0, $$Nat_is_gt([...str_out(_text_0)].length, _limit_0));
}
function $clip(_text_0, _limit_0) {
  return $cutReview($$String_trim(_text_0), _limit_0);
}
function $fitQuestion(_text_0) {
  return $clip(_text_0, $$maxQuestion());
}
function $fitAttempt(_text_0) {
  return $clip(_text_0, $$maxAttempt());
}
function $fitDifficulty(_text_0) {
  return $clip(_text_0, $$maxDifficulty());
}
function $fitName(_text_0) {
  return $clip(_text_0, $$maxName());
}
function $fitPath(_text_0) {
  return $clip(_text_0, $$maxPath());
}
function $pageFloor_if(_page_0, _low_0) {
  if (_low_0) {
    return 1;
  } else {
    return _page_0;
  }
}
function $pageFloor(_page_0) {
  return $pageFloor_if(_page_0, _page_0 < 1);
}
function $newRef(_name_0, _page_0, _path_0) {
  return { $: "ReviewRef", name: $$fitName(_name_0), page: $$pageFloor(_page_0), path: $$fitPath(_path_0), exercise: "" };
}
function $emptyRef() {
  return { $: "ReviewRef", name: "", page: 1, path: "", exercise: "" };
}
function $firstRef(_refs_0) {
  if (_refs_0.$ === "Nil") {
    return $emptyRef();
  } else {
    const _h_0 = _refs_0["head"];
    return _h_0;
  }
}
function $cardRef(_book_0, _cited_0, _turn_0) {
  if (_book_0.$ === "Some") {
    const _ref_0 = _book_0["value"];
    return _ref_0;
  } else {
    if (_cited_0.$ === "Some") {
      const _ref_1 = _cited_0["value"];
      return _ref_1;
    } else {
      return $firstRef(_turn_0);
    }
  }
}
function $newItem(_question_0, _attempt_0, _difficulty_0, _name_0, _page_0, _path_0, _errorKind_0) {
  return { $: "ReviewItem", question: $$fitQuestion(_question_0), attempt: $$fitAttempt(_attempt_0), difficulty: $$fitDifficulty(_difficulty_0), ref: $$newRef(_name_0, _page_0, _path_0), errorKind: _errorKind_0 };
}
function $keepQuestion(_question_0) {
  return $Bool_not($$fold_soBrancos(_question_0));
}
function $keepItem(_item_0) {
  const _question_0 = _item_0["question"];
  return $keepQuestion(_question_0);
}
function $sameRef(_a_0, _b_0) {
  const _name_0 = _a_0["name"];
  const _page_0 = _a_0["page"];
  const _path_0 = _a_0["path"];
  const _exercise_0 = _a_0["exercise"];
  const _name2_0 = _b_0["name"];
  const _page2_0 = _b_0["page"];
  const _path2_0 = _b_0["path"];
  const _exercise2_0 = _b_0["exercise"];
  return $Bool_and($$Bool_and($$String_eq(_name_0, _name2_0), $$Nat_is_eq(_page_0, _page2_0)), $$Bool_and($$String_eq(_path_0, _path2_0), $$String_eq(_exercise_0, _exercise2_0)));
}
function $sameItem(_a_0, _b_0) {
  const _question_0 = _a_0["question"];
  const _ref_0 = _a_0["ref"];
  const _question2_0 = _b_0["question"];
  const _ref2_0 = _b_0["ref"];
  return $Bool_and($$String_eq(_question_0, _question2_0), $$sameRef(_ref_0, _ref2_0));
}
function $dropSame_head(_h_0, _rest_0, _same_0) {
  if (_same_0) {
    return _rest_0;
  } else {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  }
}
function $dropSame_go(_items_0, _item_0) {
  if (_items_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _items_0["head"];
    const _t_0 = _items_0["tail"];
    return $dropSame_head(_h_0, $$dropSame_go(_t_0, _item_0), $$sameItem(_h_0, _item_0));
  }
}
function $takeItems_go(_xs_0, _n_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    if (_n_0 == 0) {
      return { $: "Nil" };
    } else {
      const _p_0 = _n_0 - 1;
      return { $: "Con", head: _h_0, tail: $$takeItems_go(_t_0, _p_0) };
    }
  }
}
function $addItem(_items_0, _item_0) {
  return $takeItems_go({ $: "Con", head: _item_0, tail: $$dropSame_go(_items_0, _item_0) }, $$maxItems());
}
function $replaceSame_head(_h_0, _rest_0, _item_0, _same_0) {
  if (_same_0) {
    return { $: "Con", head: _item_0, tail: _rest_0 };
  } else {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  }
}
function $replaceSame_go(_xs_0, _key_0, _item_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $replaceSame_head(_h_0, $$replaceSame_go(_t_0, _key_0, _item_0), _item_0, $$sameItem(_h_0, _key_0));
  }
}
function $replaceSame(_items_0, _key_0, _item_0) {
  return $replaceSame_go(_items_0, _key_0, _item_0);
}
function $removeSame(_items_0, _key_0) {
  return $dropSame_go(_items_0, _key_0);
}
function $reviewTitle() {
  return $msg_msg("review.title");
}
function $closeLabel() {
  return $msg_msg("review.close");
}
function $emptyTitle() {
  return $msg_msg("review.empty.title");
}
function $emptyBody() {
  return $msg_msg("review.empty.body");
}
function $countText(_n_0) {
  return $msg_msg1("review.count", "count", $$Nat_show(_n_0));
}
function $countLine_none(_total_0) {
  return $msg_msg1("review.countLine.none", "total", $$Nat_show(_total_0));
}
function $countLine_some(_due_0, _total_0, _noDue_0) {
  if (_noDue_0) {
    return $countLine_none(_total_0);
  } else {
    return $msg_msg2("review.countLine.some", "due", $$Nat_show(_due_0), "total", $$Nat_show(_total_0));
  }
}
function $countLine_known(_due_0, _total_0, _empty_0) {
  if (_empty_0) {
    return "";
  } else {
    return $countLine_some(_due_0, _total_0, $$Nat_is_eq(_due_0, 0));
  }
}
function $countLine_pick(_due_0, _total_0, _known_0) {
  if (!_known_0) {
    return $countText(_total_0);
  } else {
    return $countLine_known(_due_0, _total_0, $$Nat_is_eq(_total_0, 0));
  }
}
function $countLine(_due_0, _total_0, _known_0) {
  return $countLine_pick(_due_0, _total_0, _known_0);
}
function $pageLabel(_page_0) {
  return $msg_msg1("review.ref.page", "page", $$Nat_show(_page_0));
}
function $refLine_if(_name_0, _page_0, _unnamed_0) {
  if (_unnamed_0) {
    return $pageLabel(_page_0);
  } else {
    return $msg_msg2("review.ref.named", "name", _name_0, "page", $$Nat_show(_page_0));
  }
}
function $refLine(_name_0, _page_0) {
  return $refLine_if(_name_0, _page_0, $$String_is_empty($$String_trim(_name_0)));
}
function $refOpen_if(_name_0, _page_0, _unnamed_0) {
  if (_unnamed_0) {
    return $msg_msg1("review.ref.open.page", "page", $$Nat_show(_page_0));
  } else {
    return $msg_msg2("review.ref.open.named", "name", _name_0, "page", $$Nat_show(_page_0));
  }
}
function $refOpen(_name_0, _page_0) {
  return $refOpen_if(_name_0, _page_0, $$String_is_empty($$String_trim(_name_0)));
}
function $questionLabel() {
  return $msg_msg("review.question");
}
function $attemptLabel() {
  return $msg_msg("review.attempt");
}
function $difficultyLabel() {
  return $msg_msg("review.difficulty");
}
function $dialogTitle() {
  return $msg_msg("review.saveForReview");
}
function $saveLabel() {
  return $msg_msg("common.save");
}
function $cancelLabel() {
  return $msg_msg("common.cancel");
}
function $similarLabel() {
  return $msg_msg("review.similar");
}
function $similarTitle() {
  return $msg_msg("review.similar.title");
}
function $redoLabel() {
  return $msg_msg("review.redo");
}
function $redoTitle() {
  return $msg_msg("review.redo.title");
}
function $editLabel() {
  return $msg_msg("common.edit");
}
function $editTitle() {
  return $msg_msg("review.edit.title");
}
function $removeLabel() {
  return $msg_msg("common.remove");
}
function $removeTitle() {
  return $msg_msg("review.remove.title");
}
function $saveActionLabel() {
  return $msg_msg("review.saveForReview");
}
function $saveActionTitle() {
  return $msg_msg("review.saveAction.title");
}
function $gradesTitle() {
  return $msg_msg("review.grades.title");
}
function $allTitle() {
  return $msg_msg("review.all.title");
}
function $dueGroupTitle() {
  return $msg_msg("review.group.due");
}
function $laterGroupTitle() {
  return $msg_msg("review.group.later");
}
function $todayKicker() {
  return $msg_msg("review.kicker.today");
}
function $allDoneKicker() {
  return $msg_msg("review.kicker.done");
}
function $aheadKicker() {
  return $msg_msg("review.kicker.ahead");
}
function $refMissingWarn() {
  return $msg_msg("review.warn.missing");
}
function $refOutsideWarn() {
  return $msg_msg("review.warn.outside");
}
function $entryId(_e_0) {
  const _id_0 = _e_0["id"];
  return _id_0;
}
function $entryDue(_e_0) {
  const _due_0 = _e_0["due"];
  return _due_0;
}
function $keepEntry(_h_0, _rest_0, _keep_0) {
  if (_keep_0) {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  } else {
    return _rest_0;
  }
}
function $dueEntries(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $keepEntry(_h_0, $$dueEntries(_t_0), $$entryDue(_h_0));
  }
}
function $laterEntries(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $keepEntry(_h_0, $$laterEntries(_t_0), $$Bool_not($$entryDue(_h_0)));
  }
}
function $countEntries(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return 0;
  } else {
    const _t_0 = _xs_0["tail"];
    const _x_0 = $$countEntries(_t_0);
    return nat_chk(1 + _x_0);
  }
}
function $firstEntry(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _h_0 = _xs_0["head"];
    return { $: "Some", value: _h_0 };
  }
}
function $findEntry_step(_h_0, _rest_0, _same_0) {
  if (_same_0) {
    return { $: "Some", value: _h_0 };
  } else {
    return _rest_0;
  }
}
function $findEntry(_xs_0, _id_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $findEntry_step(_h_0, $$findEntry(_t_0, _id_0), $$String_eq($$entryId(_h_0), _id_0));
  }
}
function $preferEntry(_a_0, _b_0) {
  if (_a_0.$ === "Some") {
    const _x_0 = _a_0["value"];
    return { $: "Some", value: _x_0 };
  } else {
    return _b_0;
  }
}
function $currentEntry(_xs_0, _id_0) {
  return $preferEntry($$findEntry(_xs_0, _id_0), $$preferEntry($$firstEntry($$dueEntries(_xs_0)), $$firstEntry(_xs_0)));
}
function $positionOf_step(_found_0, _here_0, _rest_0) {
  if (_found_0) {
    return _here_0;
  } else {
    return _rest_0;
  }
}
function $positionOf_go(_xs_0, _id_0, _i_0) {
  if (_xs_0.$ === "Nil") {
    return 0;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $positionOf_step($$String_eq($$entryId(_h_0), _id_0), nat_chk(_i_0 + 1), $$positionOf_go(_t_0, _id_0, nat_chk(_i_0 + 1)));
  }
}
function $positionOf(_xs_0, _id_0) {
  return $positionOf_go(_xs_0, _id_0, 0);
}
function $progressShown(_done_0, _position_0) {
  return nat_chk(_done_0 + _position_0);
}
function $progressTotal(_done_0, _due_0) {
  return nat_chk(_done_0 + _due_0);
}
function $progressText(_shown_0, _total_0) {
  return $msg_msg2("review.progress", "shown", $$Nat_show(_shown_0), "total", $$Nat_show(_total_0));
}
function $gradeWhen(_interval_0, _result_0) {
  return $reviewschedule_returnsLabel($$reviewschedule_nextInterval(_interval_0, _result_0));
}
function $gradeButton(_id_0, _interval_0, _result_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("review-grade"), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Con", head: $$view_attrData("result", $$reviewschedule_resultTag(_result_0)), tail: { $: "Con", head: $$view_attrTitle($$reviewschedule_gradeNote(_result_0)), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-grade-name"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$reviewschedule_resultLabel(_result_0)), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-grade-when"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$gradeWhen(_interval_0, _result_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $gradesRow(_id_0, _interval_0) {
  return $view_viewEl("section", { $: "Con", head: $$view_attrClass("review-grades"), tail: { $: "Con", head: $$view_attrAria("label", $$gradesTitle()), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewEl("h3", { $: "Con", head: $$view_attrClass("review-grades-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$gradesTitle()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("review-grade-row"), tail: { $: "Nil" } }, { $: "Con", head: $$gradeButton(_id_0, _interval_0, { $: "ResultErrei" }), tail: { $: "Con", head: $$gradeButton(_id_0, _interval_0, { $: "ResultDificil" }), tail: { $: "Con", head: $$gradeButton(_id_0, _interval_0, { $: "ResultBom" }), tail: { $: "Con", head: $$gradeButton(_id_0, _interval_0, { $: "ResultFacil" }), tail: { $: "Nil" } } } } }), tail: { $: "Nil" } } });
}
function $blank(_text_0) {
  return $String_is_empty($$String_trim(_text_0));
}
function $refNodeFrom(_name_0, _page_0, _path_0, _warn_0) {
  return $view_viewEl("button", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrType("button"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrClass("review-ref"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrData("page", $$Nat_show(_page_0)), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrData("path", _path_0), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrData("name", _name_0), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_attrWhen($$blank(_warn_0), $$view_attrTitle($$refOpen(_name_0, _page_0))), tail: { $: "Con", head: $$view_attrWhen($$Bool_not($$blank(_warn_0)), $$view_attrTitle(_warn_0)), tail: { $: "Con", head: $$view_attrWhen($$Bool_not($$blank(_warn_0)), $$view_attr("disabled", "")), tail: { $: "Con", head: { $: "Con", head: $$view_attrAria("label", $$refOpen(_name_0, _page_0)), tail: { $: "Nil" } }, tail: { $: "Nil" } } } } } } } } } }), { $: "Con", head: $$view_viewText($$refLine(_name_0, _page_0)), tail: { $: "Nil" } });
}
function $refNodeWhen(_ref_0, _warn_0) {
  const _name_0 = _ref_0["name"];
  const _page_0 = _ref_0["page"];
  const _path_0 = _ref_0["path"];
  return $view_viewWhen($$Bool_not($$blank(_path_0)), $$refNodeFrom(_name_0, _page_0, _path_0, _warn_0));
}
function $savedNode(_saved_0) {
  return $view_viewWhen($$Bool_not($$blank(_saved_0)), $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-saved"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$msg_msg1("review.savedOn", "date", _saved_0)), tail: { $: "Nil" } }));
}
function $metaRow(_ref_0, _saved_0, _warn_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("review-meta"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: $$refNodeWhen(_ref_0, _warn_0), tail: { $: "Con", head: $$savedNode(_saved_0), tail: { $: "Nil" } } }));
}
function $warnNode(_warn_0) {
  return $view_viewWhen($$Bool_not($$blank(_warn_0)), $$view_viewEl("p", { $: "Con", head: $$view_attrClass("review-reference-warning"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_warn_0), tail: { $: "Nil" } }));
}
function $noteNode(_cls_0, _label_0, _text_0) {
  return $view_viewWhen($$Bool_not($$blank(_text_0)), $$view_viewEl("div", { $: "Con", head: $$view_attrClass("review-note"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-note-label"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("p", { $: "Con", head: $$view_attrClass(_cls_0), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } }), tail: { $: "Nil" } } }));
}
function $attemptLabelFor(_isBook_0) {
  if (_isBook_0) {
    return $msg_msg("review.bookAnswer");
  } else {
    return $attemptLabel();
  }
}
function $refAttemptLabel(_ref_0) {
  const _path_0 = _ref_0["path"];
  return $attemptLabelFor($$String_starts_with(_path_0, "livro:"));
}
function $notesNode(_attempt_0, _difficulty_0, _ref_0) {
  const _x_0 = $$Bool_not($$blank(_attempt_0));
  const _x_1 = $$Bool_not($$blank(_difficulty_0));
  return $view_viewWhen(_x_0 || _x_1, $$view_viewEl("div", { $: "Con", head: $$view_attrClass("review-notes"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: $$noteNode("review-attempt", $$refAttemptLabel(_ref_0), _attempt_0), tail: { $: "Con", head: $$noteNode("review-trouble", $$difficultyLabel(), _difficulty_0), tail: { $: "Nil" } } })));
}
function $cardButton(_id_0, _cls_0, _label_0, _title_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass(_cls_0), tail: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Con", head: $$view_attrTitle(_title_0), tail: { $: "Con", head: $$view_attrAria("label", _title_0), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText(_label_0), tail: { $: "Nil" } });
}
function $cardActions(_id_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("review-actions"), tail: { $: "Nil" } }, { $: "Con", head: $$cardButton(_id_0, "review-redo primary", $$redoLabel(), $$redoTitle()), tail: { $: "Con", head: $$cardButton(_id_0, "review-similar", $$similarLabel(), $$similarTitle()), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-spacer"), tail: { $: "Nil" } }, { $: "Nil" }), tail: { $: "Con", head: $$cardButton(_id_0, "review-edit", $$editLabel(), $$editTitle()), tail: { $: "Con", head: $$cardButton(_id_0, "review-remove", $$removeLabel(), $$removeTitle()), tail: { $: "Nil" } } } } } });
}
function $reviewCard(_e_0) {
  const _id_0 = _e_0["id"];
  const _question_0 = _e_0["question"];
  const _attempt_0 = _e_0["attempt"];
  const _difficulty_0 = _e_0["difficulty"];
  const _ref_0 = _e_0["ref"];
  const _saved_0 = _e_0["saved"];
  const _warn_0 = _e_0["warn"];
  return $view_viewEl("article", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrClass("review-item review-card"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Nil" } }, tail: { $: "Nil" } } }), $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$metaRow(_ref_0, _saved_0, _warn_0), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_viewEl("h3", { $: "Con", head: $$view_attrClass("review-question"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_question_0), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$warnNode(_warn_0), tail: { $: "Con", head: $$notesNode(_attempt_0, _difficulty_0, _ref_0), tail: { $: "Con", head: { $: "Con", head: $$cardActions(_id_0), tail: { $: "Nil" } }, tail: { $: "Nil" } } } } } }));
}
function $progressNode(_shown_0, _total_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("review-progress"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-kicker"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$todayKicker()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-position"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$progressText(_shown_0, _total_0)), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("progress", { $: "Con", head: $$view_attrClass("review-bar-track"), tail: { $: "Con", head: $$view_attr("max", $$Nat_show(_total_0)), tail: { $: "Con", head: $$view_attr("value", $$Nat_show(_shown_0)), tail: { $: "Con", head: $$view_attrAria("label", $$progressText(_shown_0, _total_0)), tail: { $: "Nil" } } } } }, { $: "Nil" }), tail: { $: "Nil" } } } });
}
function $aheadNode(_kicker_0, _when_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("review-progress"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-kicker"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_kicker_0), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-position"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$msg_msg("review.returnsWord")), tail: { $: "Con", head: $$view_viewText(" "), tail: { $: "Con", head: $$view_viewText(_when_0), tail: { $: "Nil" } } } }), tail: { $: "Nil" } } });
}
function $aheadKickerFor_pick(_someDue_0) {
  if (_someDue_0) {
    return $aheadKicker();
  } else {
    return $allDoneKicker();
  }
}
function $headerFor_pick(_due_0, _when_0, _id_0, _xs_0, _done_0) {
  if (_due_0) {
    return $progressNode($$progressShown(_done_0, $$positionOf($$dueEntries(_xs_0), _id_0)), $$progressTotal(_done_0, $$countEntries($$dueEntries(_xs_0))));
  } else {
    return $aheadNode($$aheadKickerFor_pick($$Bool_not($$Nat_is_eq($$countEntries($$dueEntries(_xs_0)), 0))), _when_0);
  }
}
function $headerFor(_e_0, _xs_0, _done_0) {
  const _id_0 = _e_0["id"];
  const _due_0 = _e_0["due"];
  const _when_0 = _e_0["when"];
  return $headerFor_pick(_due_0, _when_0, _id_0, _xs_0, _done_0);
}
function $entryInterval(_e_0) {
  const _interval_0 = _e_0["interval"];
  return _interval_0;
}
function $gradesWhen(_e_0, _grades_0) {
  return $view_viewWhen(_grades_0, $$gradesRow($$entryId(_e_0), $$entryInterval(_e_0)));
}
function $reviewMain_with(_e_0, _xs_0, _done_0, _grades_0) {
  return $view_viewEl("section", { $: "Con", head: $$view_attrId("review-today"), tail: { $: "Con", head: $$view_attrClass("review-main"), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("review.today.title")), tail: { $: "Nil" } } } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$headerFor(_e_0, _xs_0, _done_0), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$reviewCard(_e_0), tail: { $: "Nil" } }, tail: { $: "Con", head: $$gradesWhen(_e_0, _grades_0), tail: { $: "Nil" } } } }));
}
function $reviewMain_pick(_m_0, _xs_0, _done_0, _grades_0) {
  if (_m_0.$ === "Some") {
    const _e_0 = _m_0["value"];
    return $reviewMain_with(_e_0, _xs_0, _done_0, _grades_0);
  } else {
    return $view_viewEl("section", { $: "Con", head: $$view_attrId("review-today"), tail: { $: "Con", head: $$view_attrClass("review-main"), tail: { $: "Nil" } } }, { $: "Nil" });
  }
}
function $rowSrc_pick(_noPath_0, _name_0, _page_0) {
  if (_noPath_0) {
    return "";
  } else {
    return $refLine(_name_0, _page_0);
  }
}
function $rowSrc(_name_0, _page_0, _path_0) {
  return $rowSrc_pick($$blank(_path_0), _name_0, _page_0);
}
function $rowNode(_current_0, _e_0) {
  const _id_0 = _e_0["id"];
  const _question_0 = _e_0["question"];
  const _t_0 = _e_0["ref"];
  const _name_0 = _t_0["name"];
  const _page_0 = _t_0["page"];
  const _path_0 = _t_0["path"];
  const _due_0 = _e_0["due"];
  const _when_0 = _e_0["when"];
  return $view_viewEl("button", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrType("button"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrClass("review-row"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrData("id", _id_0), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_attrWhen($$String_eq(_id_0, _current_0), $$view_attrAria("current", "true")), tail: { $: "Nil" } } } } }), $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-row-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_question_0), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-row-meta"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-row-src"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$rowSrc(_name_0, _page_0, _path_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$view_viewWhen($$Bool_not(_due_0), $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-row-when"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_when_0), tail: { $: "Nil" } })), tail: { $: "Nil" } } })), tail: { $: "Nil" } }, tail: { $: "Nil" } } }));
}
function $rowNodes(_current_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$rowNode(_current_0, _h_0), tail: $$rowNodes(_current_0, _t_0) };
  }
}
function $groupNode(_title_0, _current_0, _xs_0) {
  return $view_viewWhen($$Bool_not($$Nat_is_eq($$countEntries(_xs_0), 0)), $$view_viewEl("div", { $: "Con", head: $$view_attrClass("review-group"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("h4", { $: "Con", head: $$view_attrClass("review-group-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_title_0), tail: { $: "Nil" } }), tail: $$rowNodes(_current_0, _xs_0) }));
}
function $reviewAside(_xs_0, _current_0, _pattern_0) {
  return $view_viewEl("aside", { $: "Con", head: $$view_attrId("review-list"), tail: { $: "Con", head: $$view_attrClass("review-all"), tail: { $: "Con", head: $$view_attrAria("label", $$allTitle()), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("review-all-head"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("h3", { $: "Nil" }, { $: "Con", head: $$view_viewText($$allTitle()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-all-count"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$Nat_show($$countEntries(_xs_0))), tail: { $: "Nil" } }), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("review-all-body"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: $$view_viewWhen($$Bool_not($$blank(_pattern_0)), $$view_viewEl("p", { $: "Con", head: $$view_attrClass("review-pattern"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_pattern_0), tail: { $: "Nil" } })), tail: { $: "Con", head: $$groupNode($$dueGroupTitle(), _current_0, $$dueEntries(_xs_0)), tail: { $: "Con", head: $$groupNode($$laterGroupTitle(), _current_0, $$laterEntries(_xs_0)), tail: { $: "Nil" } } } })), tail: { $: "Nil" } } });
}
function $currentId(_m_0) {
  if (_m_0.$ === "Some") {
    const _e_0 = _m_0["value"];
    return $entryId(_e_0);
  } else {
    return "";
  }
}
function $reviewEmpty() {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("review-empty-block"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("h3", { $: "Con", head: $$view_attrClass("review-empty-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$emptyTitle()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("p", { $: "Con", head: $$view_attrClass("review-empty"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$emptyBody()), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $reviewBoard_full(_xs_0, _m_0, _done_0, _grades_0, _pattern_0) {
  return { $: "Con", head: $$reviewMain_pick(_m_0, _xs_0, _done_0, _grades_0), tail: { $: "Con", head: $$reviewAside(_xs_0, $$currentId(_m_0), _pattern_0), tail: { $: "Nil" } } };
}
function $reviewBoard_pick(_xs_0, _id_0, _done_0, _grades_0, _empty_0, _pattern_0) {
  if (_empty_0) {
    return { $: "Con", head: $$reviewEmpty(), tail: $$view_viewWhen($$Bool_not($$blank(_pattern_0)), $$reviewAside(_xs_0, "", _pattern_0)) };
  } else {
    return $reviewBoard_full(_xs_0, $$currentEntry(_xs_0, _id_0), _done_0, _grades_0, _pattern_0);
  }
}
function $reviewBoard(_xs_0, _id_0, _done_0, _grades_0, _pattern_0) {
  return $reviewBoard_pick(_xs_0, _id_0, _done_0, _grades_0, $$Nat_is_eq($$countEntries(_xs_0), 0), _pattern_0);
}
function $courseNode(_course_0) {
  return $view_viewWhen($$Bool_not($$blank(_course_0)), $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-course"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$String_trim(_course_0)), tail: { $: "Nil" } }));
}
function $reviewBar(_course_0, _due_0, _total_0, _known_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("review-head"), tail: { $: "Nil" } }, $$view_viewJoin({ $: "Con", head: { $: "Con", head: $$view_viewEl("h2", { $: "Nil" }, { $: "Con", head: $$view_viewText($$reviewTitle()), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: $$courseNode(_course_0), tail: { $: "Con", head: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("review-count"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$countLine(_due_0, _total_0, _known_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("review-close"), tail: { $: "Con", head: $$view_attrTitle($$closeLabel()), tail: { $: "Con", head: $$view_attrAria("label", $$closeLabel()), tail: { $: "Con", head: $$view_attrOn("click", "CloseReview"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText($$closeLabel()), tail: { $: "Nil" } }), tail: { $: "Nil" } }, tail: { $: "Nil" } } } } }));
}
function $reviewQuestionField(_value_0) {
  return $view_viewEl("label", { $: "Nil" }, { $: "Con", head: $$view_viewText($$questionLabel()), tail: { $: "Con", head: $$view_viewEl("textarea", { $: "Con", head: $$view_attrId("review-question"), tail: { $: "Con", head: $$view_attr("rows", "3"), tail: { $: "Con", head: $$view_attr("required", ""), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText(_value_0), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $reviewAttemptField(_value_0) {
  return $view_viewEl("label", { $: "Nil" }, { $: "Con", head: $$view_viewText($$attemptLabel()), tail: { $: "Con", head: $$view_viewEl("textarea", { $: "Con", head: $$view_attrId("review-attempt"), tail: { $: "Con", head: $$view_attr("rows", "3"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText(_value_0), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $reviewDifficultyField(_value_0) {
  return $view_viewEl("label", { $: "Nil" }, { $: "Con", head: $$view_viewText($$difficultyLabel()), tail: { $: "Con", head: $$view_viewEl("input", { $: "Con", head: $$view_attrId("review-difficulty"), tail: { $: "Con", head: $$view_attrType("text"), tail: { $: "Con", head: $$view_attr("value", _value_0), tail: { $: "Nil" } } } }, { $: "Nil" }), tail: { $: "Nil" } } });
}
function $refHint_named(_name_0, _page_0, _unnamed_0) {
  if (_unnamed_0) {
    return $msg_msg1("review.refHint.page", "page", $$Nat_show(_page_0));
  } else {
    return $msg_msg2("review.refHint.named", "name", _name_0, "page", $$Nat_show(_page_0));
  }
}
function $refHint_if(_name_0, _page_0, _noPath_0) {
  if (_noPath_0) {
    return $msg_msg("review.refHint.none");
  } else {
    return $refHint_named(_name_0, _page_0, $$String_is_empty($$String_trim(_name_0)));
  }
}
function $refHint(_ref_0) {
  const _name_0 = _ref_0["name"];
  const _page_0 = _ref_0["page"];
  const _path_0 = _ref_0["path"];
  return $refHint_if(_name_0, _page_0, $$String_is_empty($$String_trim(_path_0)));
}
function $reviewDialogActions() {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("dialog-actions"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attr("value", "cancel"), tail: { $: "Con", head: $$view_attr("formnovalidate", ""), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText($$cancelLabel()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrId("review-save"), tail: { $: "Con", head: $$view_attr("value", "ok"), tail: { $: "Con", head: $$view_attrClass("primary"), tail: { $: "Nil" } } } }, { $: "Con", head: $$view_viewText($$saveLabel()), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $reviewDialogChildren(_question_0, _attempt_0, _difficulty_0, _hint_0) {
  return { $: "Con", head: $$view_viewEl("h2", { $: "Con", head: $$view_attrId("review-dialog-title"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$dialogTitle()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("p", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrId("review-ref"), tail: { $: "Nil" } }, tail: { $: "Con", head: { $: "Con", head: $$view_attrClass("help-lead"), tail: { $: "Nil" } }, tail: { $: "Nil" } } }), { $: "Con", head: $$view_viewText(_hint_0), tail: { $: "Nil" } }), tail: { $: "Con", head: $$reviewQuestionField(_question_0), tail: { $: "Con", head: $$reviewAttemptField(_attempt_0), tail: { $: "Con", head: $$reviewDifficultyField(_difficulty_0), tail: { $: "Con", head: $$reviewDialogActions(), tail: { $: "Nil" } } } } } } };
}
function $canFillDraft(_open_0, _current_0, _untouched_0) {
  if (!_open_0) {
    return false;
  } else {
    if (!_current_0) {
      return false;
    } else {
      return _untouched_0;
    }
  }
}
function $draftStatus(_text_0) {
  return $view_viewEl("p", { $: "Con", head: $$view_attrId("review-draft-status"), tail: { $: "Con", head: $$view_attr("role", "status"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } });
}
function $proposalEnters(_status_0) {
  const _x_0 = $$String_eq(_status_0, "approved");
  const _x_1 = $$String_eq(_status_0, "edited");
  return _x_0 || _x_1;
}
function $proposalNote_wordChar(_c_0) {
  const _u_0 = $$Char_to_u32(_c_0);
  const _x_0 = $$Bool_and(_u_0 >= 880, _u_0 <= 1023);
  const _x_1 = $$Bool_and(_u_0 >= 1024, _u_0 <= 1279);
  const _x_2 = $$Bool_and(_u_0 >= 768, _u_0 <= 879);
  const _x_3 = _x_0 || _x_1;
  const _x_4 = $$Char_is_eq(_c_0, "_");
  const _x_5 = _x_2 || _x_3;
  const _x_6 = $$Char_is_digit(_c_0);
  const _x_7 = _x_4 || _x_5;
  const _x_8 = $$Char_is_alpha(_c_0);
  const _x_9 = _x_6 || _x_7;
  return _x_8 || _x_9;
}
function $proposalNote_mapChar(_h_0, _word_0) {
  if (_word_0) {
    return _h_0;
  } else {
    return " ";
  }
}
function $proposalNote_mapList(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _rest_0 = $$proposalNote_mapList(_t_0);
    const _mapped_0 = $$proposalNote_mapChar(_h_0, $$proposalNote_wordChar(_h_0));
    return { $: "Con", head: _mapped_0, tail: _rest_0 };
  }
}
function $proposalNote_keep(_h_0, _rest_0, _blank_0) {
  if (_blank_0) {
    return _rest_0;
  } else {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  }
}
function $proposalNote_splitList(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _rest_0 = $$proposalNote_splitList(_t_0);
    const _clean_0 = $$String_trim(_h_0);
    return $proposalNote_keep(_clean_0, _rest_0, $$String_is_empty(_clean_0));
  }
}
function $proposalNote_split(_s_0) {
  return $proposalNote_splitList($$String_split(_s_0, " "));
}
function $proposalNote_words(_s_0) {
  const _normalized_0 = $$fold_normalize(_s_0);
  const _mapped_0 = $$String_from_list($$proposalNote_mapList($$String_to_list(_normalized_0)));
  return $proposalNote_split(_mapped_0);
}
function $proposalNote_countWords(_s_0) {
  return $List_length($$proposalNote_split($$fold_normalize(_s_0)));
}
function $proposalNote_padded(_words_0) {
  const _x_0 = $$String_join(_words_0, " ");
  const _x_1 = _x_0 + " ";
  return " " + _x_1;
}
function $proposalNote_found(_note_0, _found_0) {
  if (_found_0) {
    return _note_0;
  } else {
    return "";
  }
}
function $proposalNote_two(_note_0, _words_0, _studentText_0, _two_0) {
  if (!_two_0) {
    return "";
  } else {
    const _needle_0 = $$proposalNote_padded(_words_0);
    const _hay_0 = $$proposalNote_padded($$proposalNote_words(_studentText_0));
    const _found_0 = string_contains(_hay_0, _needle_0);
    return $proposalNote_found(_note_0, _found_0);
  }
}
function $proposalNote(_note_0, _studentText_0) {
  const _words_0 = $$proposalNote_words(_note_0);
  const _count_0 = $$proposalNote_countWords(_note_0);
  const _hasWord_0 = $$Nat_is_ge($$List_length(_words_0), 1);
  const _two_0 = $$Bool_and(_hasWord_0, $$Nat_is_ge(_count_0, 2));
  return $proposalNote_two(_note_0, _words_0, _studentText_0, _two_0);
}
function $Char_to_u32(_c_0) {
  const _x_0 = char_code(_c_0);
  return _x_0;
}
function $String_reverse(_s_0) {
  return $String_reverse_go(_s_0, "");
}
function $String_join(_xs_0, _sep_0) {
  if (_xs_0.$ === "Nil") {
    return "";
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $String_join_go(_t_0, _h_0, _sep_0);
  }
}
function $String_starts_with(_s_0, _p_0) {
  return $String_starts_with_go(_p_0, _s_0);
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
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
function $List_concat(_xss_0) {
  if (_xss_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xss_0["head"];
    const _t_0 = _xss_0["tail"];
    return $List_append(_h_0, $$List_concat(_t_0));
  }
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $view_viewMap_0(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$view_viewText(_h_0), tail: $$view_viewMap_0(_t_0) };
  }
}
function $view_viewMapI_go_0(_xs_0, _i_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$view_asTextI(_i_0, _h_0), tail: $$view_viewMapI_go_0(_t_0, nat_chk(_i_0 + 1)) };
  }
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $Nat_is_le(_a_0, _b_0) {
  return $Cmp_is_le(cmp_new(_a_0, _b_0));
}
function $Nat_is_eq(_a_0, _b_0) {
  return $Cmp_is_eq(cmp_new(_a_0, _b_0));
}
function $Nat_is_gt(_a_0, _b_0) {
  return $Cmp_is_gt(cmp_new(_a_0, _b_0));
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $Nat_show(_n_0) {
  const _m_0 = _n_0;
  return $Nat_show_fin(_m_0, "", $$Nat_show_put(nat_divmod(_m_0, 10)));
}
function $Nat_div(_a_0, _b_0) {
  return $Pair_fst(nat_divmod(_a_0, _b_0));
}
function $List_take(_xs_0, _n_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    if (_n_0 == 0) {
      return { $: "Nil" };
    } else {
      const _p_0 = _n_0 - 1;
      return { $: "Con", head: _h_0, tail: $$List_take(_t_0, _p_0) };
    }
  }
}
function $String_trim(_s_0) {
  return $String_trim_end($$String_trim_start(_s_0));
}
function $String_split(_s_0, _sep_0) {
  if (_s_0 === "") {
    return { $: "Con", head: "", tail: { $: "Nil" } };
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $String_split_fin(_h_0, $$String_split(_t_0, _sep_0), $$Char_is_eq(_h_0, _sep_0));
  }
}
function $Char_from_u32(_x_0) {
  return char_new(_x_0);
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
function $Char_is_alpha(_c_0) {
  const _x_0 = $$Char_is_upper(_c_0);
  const _x_1 = $$Char_is_lower(_c_0);
  return _x_0 || _x_1;
}
function $Char_is_digit(_c_0) {
  const _x_0 = char_code(_c_0);
  return $Bool_and(_x_0 >= 48, _x_0 <= 57);
}
function $Char_is_eq(_a_0, _b_0) {
  const _x_0 = char_code(_a_0);
  const _y_0 = char_code(_b_0);
  return _x_0 === _y_0;
}
function $String_from_list(_cs_0) {
  if (_cs_0.$ === "Nil") {
    return "";
  } else {
    const _h_0 = _cs_0["head"];
    const _t_0 = _cs_0["tail"];
    return _h_0 + $$String_from_list(_t_0);
  }
}
function $String_to_list(_s_0) {
  if (_s_0 === "") {
    return { $: "Nil" };
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return { $: "Con", head: _h_0, tail: $$String_to_list(_t_0) };
  }
}
function $List_length(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return 0;
  } else {
    const _t_0 = _xs_0["tail"];
    return nat_chk($$List_length(_t_0) + 1);
  }
}
function $Nat_is_ge(_a_0, _b_0) {
  return $Cmp_is_ge(cmp_new(_a_0, _b_0));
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
function $String_join_go(_xs_0, _h_0, _sep_0) {
  if (_xs_0.$ === "Nil") {
    return _h_0;
  } else {
    const _h2_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_0 = $$String_join_go(_t_0, _h2_0, _sep_0);
    const _x_1 = _sep_0 + _x_0;
    return _h_0 + _x_1;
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
function $Cmp_is_le(_c_0) {
  if (_c_0.$ === "GT") {
    return false;
  } else {
    return true;
  }
}
function $Cmp_is_gt(_c_0) {
  if (_c_0.$ === "GT") {
    return true;
  } else {
    return false;
  }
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
function $Pair_fst(_p_0) {
  const _a_0 = _p_0["fst"];
  return _a_0;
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
function $String_split_fin(_c_0, _r_0, _cut_0) {
  if (!_cut_0) {
    return $String_split_push(_c_0, _r_0);
  } else {
    return { $: "Con", head: "", tail: _r_0 };
  }
}
function $Char_is_upper(_c_0) {
  const _x_0 = char_code(_c_0);
  return $Bool_and(_x_0 >= 65, _x_0 <= 90);
}
function $Char_is_lower(_c_0) {
  const _x_0 = char_code(_c_0);
  return $Bool_and(_x_0 >= 97, _x_0 <= 122);
}
function $Cmp_is_ge(_c_0) {
  if (_c_0.$ === "LT") {
    return false;
  } else {
    return true;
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
function $Char_is_space(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = _x_0 === 32;
  const _x_2 = $$Bool_and(_x_0 >= 9, _x_0 <= 13);
  return _x_1 || _x_2;
}
function $String_split_push(_c_0, _ps_0) {
  if (_ps_0.$ === "Nil") {
    return { $: "Con", head: _c_0 + "", tail: { $: "Nil" } };
  } else {
    const _h_0 = _ps_0["head"];
    const _t_0 = _ps_0["tail"];
    return { $: "Con", head: _c_0 + _h_0, tail: _t_0 };
  }
}
var $$msg_esc = $msg_esc;
var $$msg_mark = $msg_mark;
var $$msg_sep = $msg_sep;
var $$Char_to_u32 = $Char_to_u32;
var $$msg_escapeChar = $msg_escapeChar;
var $$String_reverse = $String_reverse;
var $$msg_escape = $msg_escape;
var $$msg_escapeParts = $msg_escapeParts;
var $$String_join = $String_join;
var $$view_attrGet_go = $view_attrGet_go;
var $$String_eq = $String_eq;
var $$view_boolStr = $view_boolStr;
var $$String_is_empty = $String_is_empty;
var $$view_classNext_on = $view_classNext_on;
var $$view_classValue = $view_classValue;
var $$errorkind_kindTag = $errorkind_kindTag;
var $$errorkind_findKind = $errorkind_findKind;
var $$errorkind_kindsOrder = $errorkind_kindsOrder;
var $$Nat_is_le = $Nat_is_le;
var $$errorkind_patternDays = $errorkind_patternDays;
var $$errorkind_inPatternWindow = $errorkind_inPatternWindow;
var $$Nat_is_eq = $Nat_is_eq;
var $$Nat_is_gt = $Nat_is_gt;
var $$errorkind_topKind = $errorkind_topKind;
var $$Bool_not = $Bool_not;
var $$Bool_and = $Bool_and;
var $$Nat_show = $Nat_show;
var $$errorkind_patternKey = $errorkind_patternKey;
var $$reviewschedule_resultTag = $reviewschedule_resultTag;
var $$Nat_div = $Nat_div;
var $$reviewschedule_maxIntervalDays = $reviewschedule_maxIntervalDays;
var $$reviewschedule_nextInterval = $reviewschedule_nextInterval;
var $$reviewschedule_nextReps = $reviewschedule_nextReps;
var $$reviewschedule_nextLapses = $reviewschedule_nextLapses;
var $$reviewschedule_nextDue = $reviewschedule_nextDue;
var $$reviewschedule_resultKind = $reviewschedule_resultKind;
var $$reviewschedule_historyCap = $reviewschedule_historyCap;
var $$reviewschedule_amendKind_head = $reviewschedule_amendKind_head;
var $$String_trim = $String_trim;
var $$reviewschedule_keyExercise = $reviewschedule_keyExercise;
var $$reviewschedule_keyParts = $reviewschedule_keyParts;
var $$reviewschedule_keyHasPipe = $reviewschedule_keyHasPipe;
var $$String_split = $String_split;
var $$reviewschedule_escapeKeyChar = $reviewschedule_escapeKeyChar;
var $$reviewschedule_escapeKeyPart = $reviewschedule_escapeKeyPart;
var $$reviewschedule_escapeKeyParts = $reviewschedule_escapeKeyParts;
var $$reviewschedule_dayDiff = $reviewschedule_dayDiff;
var $$Char_from_u32 = $Char_from_u32;
var $$fold_foldChar_cyrillicUpper = $fold_foldChar_cyrillicUpper;
var $$fold_foldChar_greekUpper = $fold_foldChar_greekUpper;
var $$fold_asciiUpper = $fold_asciiUpper;
var $$fold_foldChar = $fold_foldChar;
var $$fold_normalize = $fold_normalize;
var $$fold_matchesAny_hit = $fold_matchesAny_hit;
var $$fold_matchesAny_any = $fold_matchesAny_any;
var $$fold_ehBranco_faixa = $fold_ehBranco_faixa;
var $$fold_ehBranco_contiguos = $fold_ehBranco_contiguos;
var $$fold_ehBranco = $fold_ehBranco;
var $$fold_soBrancos = $fold_soBrancos;
var $$maxQuestion = $maxQuestion;
var $$maxAttempt = $maxAttempt;
var $$maxDifficulty = $maxDifficulty;
var $$maxName = $maxName;
var $$maxPath = $maxPath;
var $$fitName = $fitName;
var $$pageFloor = $pageFloor;
var $$fitPath = $fitPath;
var $$fitQuestion = $fitQuestion;
var $$fitAttempt = $fitAttempt;
var $$fitDifficulty = $fitDifficulty;
var $$newRef = $newRef;
var $$sameRef = $sameRef;
var $$dropSame_go = $dropSame_go;
var $$sameItem = $sameItem;
var $$takeItems_go = $takeItems_go;
var $$maxItems = $maxItems;
var $$replaceSame_go = $replaceSame_go;
var $$dueEntries = $dueEntries;
var $$entryDue = $entryDue;
var $$laterEntries = $laterEntries;
var $$countEntries = $countEntries;
var $$findEntry = $findEntry;
var $$entryId = $entryId;
var $$firstEntry = $firstEntry;
var $$preferEntry = $preferEntry;
var $$positionOf_go = $positionOf_go;
var $$view_attrType = $view_attrType;
var $$view_attrClass = $view_attrClass;
var $$view_attrData = $view_attrData;
var $$reviewschedule_gradeNote = $reviewschedule_gradeNote;
var $$view_attrTitle = $view_attrTitle;
var $$reviewschedule_resultLabel = $reviewschedule_resultLabel;
var $$view_viewText = $view_viewText;
var $$view_viewEl = $view_viewEl;
var $$gradeWhen = $gradeWhen;
var $$gradesTitle = $gradesTitle;
var $$view_attrAria = $view_attrAria;
var $$gradeButton = $gradeButton;
var $$blank = $blank;
var $$refOpen = $refOpen;
var $$view_attrWhen = $view_attrWhen;
var $$view_attr = $view_attr;
var $$view_attrJoin = $view_attrJoin;
var $$refLine = $refLine;
var $$refNodeFrom = $refNodeFrom;
var $$msg_msg1 = $msg_msg1;
var $$refNodeWhen = $refNodeWhen;
var $$savedNode = $savedNode;
var $$view_viewJoin = $view_viewJoin;
var $$String_starts_with = $String_starts_with;
var $$refAttemptLabel = $refAttemptLabel;
var $$noteNode = $noteNode;
var $$difficultyLabel = $difficultyLabel;
var $$redoLabel = $redoLabel;
var $$redoTitle = $redoTitle;
var $$cardButton = $cardButton;
var $$similarLabel = $similarLabel;
var $$similarTitle = $similarTitle;
var $$editLabel = $editLabel;
var $$editTitle = $editTitle;
var $$removeLabel = $removeLabel;
var $$removeTitle = $removeTitle;
var $$metaRow = $metaRow;
var $$warnNode = $warnNode;
var $$notesNode = $notesNode;
var $$cardActions = $cardActions;
var $$todayKicker = $todayKicker;
var $$progressText = $progressText;
var $$msg_msg = $msg_msg;
var $$positionOf = $positionOf;
var $$progressShown = $progressShown;
var $$progressTotal = $progressTotal;
var $$aheadKickerFor_pick = $aheadKickerFor_pick;
var $$entryInterval = $entryInterval;
var $$gradesRow = $gradesRow;
var $$view_attrId = $view_attrId;
var $$headerFor = $headerFor;
var $$reviewCard = $reviewCard;
var $$gradesWhen = $gradesWhen;
var $$rowSrc = $rowSrc;
var $$view_viewWhen = $view_viewWhen;
var $$rowNode = $rowNode;
var $$rowNodes = $rowNodes;
var $$allTitle = $allTitle;
var $$dueGroupTitle = $dueGroupTitle;
var $$groupNode = $groupNode;
var $$laterGroupTitle = $laterGroupTitle;
var $$emptyTitle = $emptyTitle;
var $$emptyBody = $emptyBody;
var $$reviewMain_pick = $reviewMain_pick;
var $$currentId = $currentId;
var $$reviewAside = $reviewAside;
var $$reviewEmpty = $reviewEmpty;
var $$currentEntry = $currentEntry;
var $$reviewTitle = $reviewTitle;
var $$courseNode = $courseNode;
var $$countLine = $countLine;
var $$closeLabel = $closeLabel;
var $$view_attrOn = $view_attrOn;
var $$questionLabel = $questionLabel;
var $$attemptLabel = $attemptLabel;
var $$cancelLabel = $cancelLabel;
var $$saveLabel = $saveLabel;
var $$dialogTitle = $dialogTitle;
var $$reviewQuestionField = $reviewQuestionField;
var $$reviewAttemptField = $reviewAttemptField;
var $$reviewDifficultyField = $reviewDifficultyField;
var $$reviewDialogActions = $reviewDialogActions;
var $$Char_is_alpha = $Char_is_alpha;
var $$Char_is_digit = $Char_is_digit;
var $$Char_is_eq = $Char_is_eq;
var $$proposalNote_mapList = $proposalNote_mapList;
var $$proposalNote_wordChar = $proposalNote_wordChar;
var $$proposalNote_mapChar = $proposalNote_mapChar;
var $$proposalNote_splitList = $proposalNote_splitList;
var $$String_to_list = $String_to_list;
var $$String_from_list = $String_from_list;
var $$proposalNote_split = $proposalNote_split;
var $$proposalNote_padded = $proposalNote_padded;
var $$proposalNote_words = $proposalNote_words;
var $$proposalNote_countWords = $proposalNote_countWords;
var $$List_length = $List_length;
var $$Nat_is_ge = $Nat_is_ge;
var $$String_order = $String_order;
var $$List_append = $List_append;
var $$List_concat = $List_concat;
var $$view_viewMap_0 = $view_viewMap_0;
var $$view_asTextI = $view_asTextI;
var $$view_viewMapI_go_0 = $view_viewMapI_go_0;
var $$Nat_show_put = $Nat_show_put;
var $$List_take = $List_take;
var $$String_trim_start = $String_trim_start;
var $$String_take = $String_take;
var $$Char_is_upper = $Char_is_upper;
var $$Char_is_lower = $Char_is_lower;
var $$String_join_go = $String_join_go;
var $$Char_is_space = $Char_is_space;
var review_default = {
  "msg:mark": run_lib(() => str_out(run_loop($msg_mark())), 0),
  "msg:sep": run_lib(() => str_out(run_loop($msg_sep())), 0),
  "msg:esc": run_lib(() => str_out(run_loop($msg_esc())), 0),
  "msg:charStr": run_lib((a0) => str_out(run_loop($msg_charStr(str_in(a0)))), 1),
  "msg:escapeChar.go": run_lib((a0, a1) => str_out(run_loop($msg_escapeChar_go(str_in(a0), a1))), 2),
  "msg:escapeChar": run_lib((a0) => str_out(run_loop($msg_escapeChar(str_in(a0)))), 1),
  "msg:escapeGo": run_lib((a0, a1) => str_out(run_loop($msg_escapeGo(str_in(a0), str_in(a1)))), 2),
  "msg:escape": run_lib((a0) => str_out(run_loop($msg_escape(str_in(a0)))), 1),
  "msg:escapeParts": run_lib((a0) => run_loop($msg_escapeParts(a0)), 1),
  "msg:pack": run_lib((a0) => str_out(run_loop($msg_pack(a0))), 1),
  "msg:msg": run_lib((a0) => str_out(run_loop($msg_msg(str_in(a0)))), 1),
  "msg:msg1": run_lib((a0, a1, a2) => str_out(run_loop($msg_msg1(str_in(a0), str_in(a1), str_in(a2)))), 3),
  "msg:msg2": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($msg_msg2(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4)))), 5),
  "msg:msg3": run_lib((a0, a1, a2, a3, a4, a5, a6) => str_out(run_loop($msg_msg3(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6)))), 7),
  "msg:msg4": run_lib((a0, a1, a2, a3, a4, a5, a6, a7, a8) => str_out(run_loop($msg_msg4(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6), str_in(a7), str_in(a8)))), 9),
  "msg:isMsg": run_lib((a0) => run_loop($msg_isMsg(str_in(a0))), 1),
  "view:attr": run_lib((a0, a1) => run_loop($view_attr(str_in(a0), str_in(a1))), 2),
  "view:classOn": run_lib((a0, a1) => run_loop($view_classOn(str_in(a0), a1)), 2),
  "view:viewEl": run_lib((a0, a1, a2) => run_loop($view_viewEl(str_in(a0), a1, a2)), 3),
  "view:viewText": run_lib((a0) => run_loop($view_viewText(str_in(a0))), 1),
  "view:viewKey": run_lib((a0, a1, a2, a3) => run_loop($view_viewKey(str_in(a0), str_in(a1), a2, a3)), 4),
  "view:tagOf": run_lib((a0) => str_out(run_loop($view_tagOf(a0))), 1),
  "view:attrsOf": run_lib((a0) => run_loop($view_attrsOf(a0)), 1),
  "view:kidsOf": run_lib((a0) => run_loop($view_kidsOf(a0)), 1),
  "view:textOf": run_lib((a0) => str_out(run_loop($view_textOf(a0))), 1),
  "view:isText": run_lib((a0) => run_loop($view_isText(a0)), 1),
  "view:attrGet.choose": run_lib((a0, a1, a2) => run_loop($view_attrGet_choose(str_in(a0), a1, a2)), 3),
  "view:attrGet.go": run_lib((a0, a1) => run_loop($view_attrGet_go(a0, str_in(a1))), 2),
  "view:attrGet": run_lib((a0, a1) => run_loop($view_attrGet(a0, str_in(a1))), 2),
  "view:attrWhen": run_lib((a0, a1) => run_loop($view_attrWhen(a0, a1)), 2),
  "view:attrConcat": run_lib((a0, a1) => run_loop($view_attrConcat(a0, a1)), 2),
  "view:attrJoin": run_lib((a0) => run_loop($view_attrJoin(a0)), 1),
  "view:attrId": run_lib((a0) => run_loop($view_attrId(str_in(a0))), 1),
  "view:attrClass": run_lib((a0) => run_loop($view_attrClass(str_in(a0))), 1),
  "view:attrType": run_lib((a0) => run_loop($view_attrType(str_in(a0))), 1),
  "view:attrTitle": run_lib((a0) => run_loop($view_attrTitle(str_in(a0))), 1),
  "view:attrKey": run_lib((a0) => run_loop($view_attrKey(str_in(a0))), 1),
  "view:attrOn": run_lib((a0, a1) => run_loop($view_attrOn(str_in(a0), str_in(a1))), 2),
  "view:attrData": run_lib((a0, a1) => run_loop($view_attrData(str_in(a0), str_in(a1))), 2),
  "view:attrAria": run_lib((a0, a1) => run_loop($view_attrAria(str_in(a0), str_in(a1))), 2),
  "view:boolStr": run_lib((a0) => str_out(run_loop($view_boolStr(a0))), 1),
  "view:attrBool": run_lib((a0, a1) => run_loop($view_attrBool(str_in(a0), a1)), 2),
  "view:classAppend.empty": run_lib((a0, a1, a2) => str_out(run_loop($view_classAppend_empty(str_in(a0), str_in(a1), a2))), 3),
  "view:classAppend": run_lib((a0, a1) => str_out(run_loop($view_classAppend(str_in(a0), str_in(a1)))), 2),
  "view:classNext.emptyName": run_lib((a0, a1, a2) => str_out(run_loop($view_classNext_emptyName(str_in(a0), str_in(a1), a2))), 3),
  "view:classNext.on": run_lib((a0, a1, a2) => str_out(run_loop($view_classNext_on(str_in(a0), a1, str_in(a2)))), 3),
  "view:classValue.go": run_lib((a0, a1) => str_out(run_loop($view_classValue_go(a0, str_in(a1)))), 2),
  "view:classValue": run_lib((a0) => str_out(run_loop($view_classValue(a0))), 1),
  "view:classes": run_lib((a0) => run_loop($view_classes(a0)), 1),
  "view:viewWhen": run_lib((a0, a1) => run_loop($view_viewWhen(a0, a1)), 2),
  "view:viewWhenAll": run_lib((a0, a1) => run_loop($view_viewWhenAll(a0, a1)), 2),
  "view:viewConcat": run_lib((a0, a1) => run_loop($view_viewConcat(a0, a1)), 2),
  "view:viewJoin": run_lib((a0) => run_loop($view_viewJoin(a0)), 1),
  "view:viewMapText": run_lib((a0) => run_loop($view_viewMapText(a0)), 1),
  "view:asTextI": run_lib((a0, a1) => run_loop($view_asTextI(nat_in(a0), str_in(a1))), 2),
  "view:viewMapTextI.go": run_lib((a0, a1) => run_loop($view_viewMapTextI_go(a0, nat_in(a1))), 2),
  "view:viewMapTextI": run_lib((a0) => run_loop($view_viewMapTextI(a0)), 1),
  "errorkind:kindTag": run_lib((a0) => str_out(run_loop($errorkind_kindTag(a0))), 1),
  "errorkind:kindLabel": run_lib((a0) => str_out(run_loop($errorkind_kindLabel(a0))), 1),
  "errorkind:kindsOrder": run_lib(() => run_loop($errorkind_kindsOrder()), 0),
  "errorkind:findKind.match": run_lib((a0, a1, a2) => run_loop($errorkind_findKind_match(a0, a1, a2)), 3),
  "errorkind:findKind": run_lib((a0, a1) => run_loop($errorkind_findKind(a0, str_in(a1))), 2),
  "errorkind:kindFromTag": run_lib((a0) => run_loop($errorkind_kindFromTag(str_in(a0))), 1),
  "errorkind:patternDays": run_lib(() => run_loop($errorkind_patternDays()), 0),
  "errorkind:inPatternWindow": run_lib((a0, a1) => run_loop($errorkind_inPatternWindow(nat_in(a0), nat_in(a1))), 2),
  "errorkind:patternKindAt.inside": run_lib((a0, a1) => run_loop($errorkind_patternKindAt_inside(a0, a1)), 2),
  "errorkind:patternKindAt": run_lib((a0, a1, a2) => run_loop($errorkind_patternKindAt(a0, nat_in(a1), nat_in(a2))), 3),
  "errorkind:topKind.choose": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($errorkind_topKind_choose(a0, a1, nat_in(a2), a3, nat_in(a4), a5)), 6),
  "errorkind:topKind.compare": run_lib((a0, a1, a2) => run_loop($errorkind_topKind_compare(a0, nat_in(a1), a2)), 3),
  "errorkind:topKind.take": run_lib((a0, a1, a2) => run_loop($errorkind_topKind_take(a0, nat_in(a1), a2)), 3),
  "errorkind:topKind": run_lib((a0) => run_loop($errorkind_topKind(a0)), 1),
  "errorkind:patternOf.majority": run_lib((a0, a1, a2, a3) => run_loop($errorkind_patternOf_majority(a0, a1, nat_in(a2), nat_in(a3))), 4),
  "errorkind:patternOf.top": run_lib((a0, a1) => run_loop($errorkind_patternOf_top(a0, nat_in(a1))), 2),
  "errorkind:patternOf.enough": run_lib((a0, a1, a2) => run_loop($errorkind_patternOf_enough(a0, a1, nat_in(a2))), 3),
  "errorkind:patternOf": run_lib((a0, a1) => run_loop($errorkind_patternOf(a0, nat_in(a1))), 2),
  "errorkind:patternKey": run_lib((a0) => str_out(run_loop($errorkind_patternKey(a0))), 1),
  "errorkind:patternText": run_lib((a0, a1) => str_out(run_loop($errorkind_patternText(a0, str_in(a1)))), 2),
  "reviewschedule:historyCap": run_lib(() => run_loop($reviewschedule_historyCap()), 0),
  "reviewschedule:maxIntervalDays": run_lib(() => run_loop($reviewschedule_maxIntervalDays()), 0),
  "reviewschedule:resultCount": run_lib(() => run_loop($reviewschedule_resultCount()), 0),
  "reviewschedule:resultTag": run_lib((a0) => str_out(run_loop($reviewschedule_resultTag(a0))), 1),
  "reviewschedule:resultLabel": run_lib((a0) => str_out(run_loop($reviewschedule_resultLabel(a0))), 1),
  "reviewschedule:resultsOrder": run_lib(() => run_loop($reviewschedule_resultsOrder()), 0),
  "reviewschedule:tagMatches": run_lib((a0, a1) => run_loop($reviewschedule_tagMatches(a0, str_in(a1))), 2),
  "reviewschedule:firstInterval": run_lib((a0) => run_loop($reviewschedule_firstInterval(a0)), 1),
  "reviewschedule:growInterval": run_lib((a0, a1) => run_loop($reviewschedule_growInterval(nat_in(a0), a1)), 2),
  "reviewschedule:intervalZero": run_lib((a0, a1, a2) => run_loop($reviewschedule_intervalZero(nat_in(a0), a1, a2)), 3),
  "reviewschedule:nextInterval": run_lib((a0, a1) => run_loop($reviewschedule_nextInterval(nat_in(a0), a1)), 2),
  "reviewschedule:nextDue": run_lib((a0, a1, a2) => run_loop($reviewschedule_nextDue(nat_in(a0), nat_in(a1), a2)), 3),
  "reviewschedule:isDue": run_lib((a0, a1) => run_loop($reviewschedule_isDue(nat_in(a0), nat_in(a1))), 2),
  "reviewschedule:intervalLabel": run_lib((a0) => str_out(run_loop($reviewschedule_intervalLabel(nat_in(a0)))), 1),
  "reviewschedule:returnLabel.if": run_lib((a0, a1) => str_out(run_loop($reviewschedule_returnLabel_if(nat_in(a0), a1))), 2),
  "reviewschedule:returnLabel": run_lib((a0) => str_out(run_loop($reviewschedule_returnLabel(nat_in(a0)))), 1),
  "reviewschedule:returnsLabel.if": run_lib((a0, a1) => str_out(run_loop($reviewschedule_returnsLabel_if(nat_in(a0), a1))), 2),
  "reviewschedule:returnsLabel": run_lib((a0) => str_out(run_loop($reviewschedule_returnsLabel(nat_in(a0)))), 1),
  "reviewschedule:nextReps": run_lib((a0, a1) => run_loop($reviewschedule_nextReps(nat_in(a0), a1)), 2),
  "reviewschedule:nextLapses": run_lib((a0, a1) => run_loop($reviewschedule_nextLapses(nat_in(a0), a1)), 2),
  "reviewschedule:stateAfter": run_lib((a0, a1, a2) => run_loop($reviewschedule_stateAfter(nat_in(a0), a1, a2)), 3),
  "reviewschedule:migratedState": run_lib((a0) => run_loop($reviewschedule_migratedState(nat_in(a0))), 1),
  "reviewschedule:resultKind": run_lib((a0, a1) => run_loop($reviewschedule_resultKind(a0, a1)), 2),
  "reviewschedule:pushHistory": run_lib((a0, a1, a2, a3) => run_loop($reviewschedule_pushHistory(a0, nat_in(a1), a2, a3)), 4),
  "reviewschedule:amendKind.head": run_lib((a0, a1) => run_loop($reviewschedule_amendKind_head(a0, a1)), 2),
  "reviewschedule:amendKind": run_lib((a0, a1) => run_loop($reviewschedule_amendKind(a0, a1)), 2),
  "reviewschedule:keyExercise": run_lib((a0, a1) => run_loop($reviewschedule_keyExercise(str_in(a0), a1)), 2),
  "reviewschedule:keyParts": run_lib((a0, a1, a2, a3, a4) => run_loop($reviewschedule_keyParts(str_in(a0), str_in(a1), nat_in(a2), str_in(a3), str_in(a4))), 5),
  "reviewschedule:legacyKeySource": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($reviewschedule_legacyKeySource(str_in(a0), str_in(a1), nat_in(a2), str_in(a3), str_in(a4)))), 5),
  "reviewschedule:keyHasPipe": run_lib((a0) => run_loop($reviewschedule_keyHasPipe(a0)), 1),
  "reviewschedule:escapeKeyChar": run_lib((a0, a1, a2) => str_out(run_loop($reviewschedule_escapeKeyChar(str_in(a0), str_in(a1), str_in(a2)))), 3),
  "reviewschedule:escapeKeyPart": run_lib((a0) => str_out(run_loop($reviewschedule_escapeKeyPart(str_in(a0)))), 1),
  "reviewschedule:escapeKeyParts": run_lib((a0) => run_loop($reviewschedule_escapeKeyParts(a0)), 1),
  "reviewschedule:keySource.join": run_lib((a0, a1) => str_out(run_loop($reviewschedule_keySource_join(a0, a1))), 2),
  "reviewschedule:keySource": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($reviewschedule_keySource(str_in(a0), str_in(a1), nat_in(a2), str_in(a3), str_in(a4)))), 5),
  "reviewschedule:sameId": run_lib((a0, a1) => run_loop($reviewschedule_sameId(str_in(a0), str_in(a1))), 2),
  "reviewschedule:refState.lib": run_lib((a0) => run_loop($reviewschedule_refState_lib(a0)), 1),
  "reviewschedule:refState.missing": run_lib((a0, a1) => run_loop($reviewschedule_refState_missing(a0, a1)), 2),
  "reviewschedule:refState": run_lib((a0, a1, a2) => run_loop($reviewschedule_refState(a0, a1, a2)), 3),
  "reviewschedule:refNote": run_lib((a0) => str_out(run_loop($reviewschedule_refNote(a0))), 1),
  "reviewschedule:explainFirst": run_lib((a0) => str_out(run_loop($reviewschedule_explainFirst(a0))), 1),
  "reviewschedule:explainGrow": run_lib((a0, a1) => str_out(run_loop($reviewschedule_explainGrow(a0, nat_in(a1)))), 2),
  "reviewschedule:explainFrom": run_lib((a0, a1, a2, a3) => str_out(run_loop($reviewschedule_explainFrom(nat_in(a0), a1, nat_in(a2), a3))), 4),
  "reviewschedule:explain": run_lib((a0, a1) => str_out(run_loop($reviewschedule_explain(nat_in(a0), a1))), 2),
  "reviewschedule:dayDiff": run_lib((a0, a1) => run_loop($reviewschedule_dayDiff(nat_in(a0), nat_in(a1))), 2),
  "reviewschedule:nextLabel.tomorrow": run_lib((a0, a1, a2) => str_out(run_loop($reviewschedule_nextLabel_tomorrow(nat_in(a0), nat_in(a1), a2))), 3),
  "reviewschedule:nextLabel.due": run_lib((a0, a1, a2) => str_out(run_loop($reviewschedule_nextLabel_due(nat_in(a0), nat_in(a1), a2))), 3),
  "reviewschedule:nextLabel": run_lib((a0, a1) => str_out(run_loop($reviewschedule_nextLabel(nat_in(a0), nat_in(a1)))), 2),
  "reviewschedule:reviewTodayTitle": run_lib(() => str_out(run_loop($reviewschedule_reviewTodayTitle())), 0),
  "reviewschedule:filterLabel": run_lib(() => str_out(run_loop($reviewschedule_filterLabel())), 0),
  "reviewschedule:allCoursesLabel": run_lib(() => str_out(run_loop($reviewschedule_allCoursesLabel())), 0),
  "reviewschedule:dueCount.some": run_lib((a0) => str_out(run_loop($reviewschedule_dueCount_some(nat_in(a0)))), 1),
  "reviewschedule:dueCount.zero": run_lib((a0, a1) => str_out(run_loop($reviewschedule_dueCount_zero(nat_in(a0), a1))), 2),
  "reviewschedule:dueCount": run_lib((a0) => str_out(run_loop($reviewschedule_dueCount(nat_in(a0)))), 1),
  "reviewschedule:noDueText": run_lib(() => str_out(run_loop($reviewschedule_noDueText())), 0),
  "reviewschedule:historyTitle": run_lib(() => str_out(run_loop($reviewschedule_historyTitle())), 0),
  "reviewschedule:historyEmpty": run_lib(() => str_out(run_loop($reviewschedule_historyEmpty())), 0),
  "reviewschedule:nextReviewPrefix": run_lib(() => str_out(run_loop($reviewschedule_nextReviewPrefix())), 0),
  "reviewschedule:notInNotebook": run_lib(() => str_out(run_loop($reviewschedule_notInNotebook())), 0),
  "reviewschedule:gradeNote": run_lib((a0) => str_out(run_loop($reviewschedule_gradeNote(a0))), 1),
  "fold:charStr": run_lib((a0) => str_out(run_loop($fold_charStr(str_in(a0)))), 1),
  "fold:asciiUpper": run_lib((a0) => run_loop($fold_asciiUpper(a0)), 1),
  "fold:foldChar.ascii": run_lib((a0) => str_out(run_loop($fold_foldChar_ascii(a0))), 1),
  "fold:foldChar.latin": run_lib((a0, a1) => str_out(run_loop($fold_foldChar_latin(str_in(a0), a1))), 2),
  "fold:foldChar.greekUpper": run_lib((a0) => run_loop($fold_foldChar_greekUpper(a0)), 1),
  "fold:foldChar.cyrillicUpper": run_lib((a0) => run_loop($fold_foldChar_cyrillicUpper(a0)), 1),
  "fold:foldChar.cyrillic": run_lib((a0, a1, a2) => str_out(run_loop($fold_foldChar_cyrillic(str_in(a0), a1, a2))), 3),
  "fold:foldChar.greek": run_lib((a0, a1, a2) => str_out(run_loop($fold_foldChar_greek(str_in(a0), a1, a2))), 3),
  "fold:foldChar.if": run_lib((a0, a1, a2) => str_out(run_loop($fold_foldChar_if(str_in(a0), a1, a2))), 3),
  "fold:foldChar.go": run_lib((a0, a1) => str_out(run_loop($fold_foldChar_go(str_in(a0), a1))), 2),
  "fold:foldChar": run_lib((a0) => str_out(run_loop($fold_foldChar(str_in(a0)))), 1),
  "fold:normalize": run_lib((a0) => str_out(run_loop($fold_normalize(str_in(a0)))), 1),
  "fold:matchesAny.hit": run_lib((a0, a1) => run_loop($fold_matchesAny_hit(str_in(a0), str_in(a1))), 2),
  "fold:matchesAny.any": run_lib((a0, a1) => run_loop($fold_matchesAny_any(str_in(a0), a1)), 2),
  "fold:matchesAny": run_lib((a0, a1) => run_loop($fold_matchesAny(str_in(a0), a1)), 2),
  "fold:ehBranco.faixa": run_lib((a0, a1, a2) => run_loop($fold_ehBranco_faixa(a0, a1, a2)), 3),
  "fold:ehBranco.contiguos": run_lib((a0) => run_loop($fold_ehBranco_contiguos(a0)), 1),
  "fold:ehBranco": run_lib((a0) => run_loop($fold_ehBranco(str_in(a0))), 1),
  "fold:soBrancos": run_lib((a0) => run_loop($fold_soBrancos(str_in(a0))), 1),
  maxQuestion: run_lib(() => run_loop($maxQuestion()), 0),
  maxAttempt: run_lib(() => run_loop($maxAttempt()), 0),
  maxDifficulty: run_lib(() => run_loop($maxDifficulty()), 0),
  maxName: run_lib(() => run_loop($maxName()), 0),
  maxPath: run_lib(() => run_loop($maxPath()), 0),
  maxItems: run_lib(() => run_loop($maxItems()), 0),
  "cutReview.if": run_lib((a0, a1, a2) => str_out(run_loop($cutReview_if(str_in(a0), nat_in(a1), a2))), 3),
  cutReview: run_lib((a0, a1) => str_out(run_loop($cutReview(str_in(a0), nat_in(a1)))), 2),
  clip: run_lib((a0, a1) => str_out(run_loop($clip(str_in(a0), nat_in(a1)))), 2),
  fitQuestion: run_lib((a0) => str_out(run_loop($fitQuestion(str_in(a0)))), 1),
  fitAttempt: run_lib((a0) => str_out(run_loop($fitAttempt(str_in(a0)))), 1),
  fitDifficulty: run_lib((a0) => str_out(run_loop($fitDifficulty(str_in(a0)))), 1),
  fitName: run_lib((a0) => str_out(run_loop($fitName(str_in(a0)))), 1),
  fitPath: run_lib((a0) => str_out(run_loop($fitPath(str_in(a0)))), 1),
  "pageFloor.if": run_lib((a0, a1) => run_loop($pageFloor_if(nat_in(a0), a1)), 2),
  pageFloor: run_lib((a0) => run_loop($pageFloor(nat_in(a0))), 1),
  newRef: run_lib((a0, a1, a2) => run_loop($newRef(str_in(a0), nat_in(a1), str_in(a2))), 3),
  emptyRef: run_lib(() => run_loop($emptyRef()), 0),
  firstRef: run_lib((a0) => run_loop($firstRef(a0)), 1),
  cardRef: run_lib((a0, a1, a2) => run_loop($cardRef(a0, a1, a2)), 3),
  newItem: run_lib((a0, a1, a2, a3, a4, a5, a6) => run_loop($newItem(str_in(a0), str_in(a1), str_in(a2), str_in(a3), nat_in(a4), str_in(a5), a6)), 7),
  keepQuestion: run_lib((a0) => run_loop($keepQuestion(str_in(a0))), 1),
  keepItem: run_lib((a0) => run_loop($keepItem(a0)), 1),
  sameRef: run_lib((a0, a1) => run_loop($sameRef(a0, a1)), 2),
  sameItem: run_lib((a0, a1) => run_loop($sameItem(a0, a1)), 2),
  "dropSame.head": run_lib((a0, a1, a2) => run_loop($dropSame_head(a0, a1, a2)), 3),
  "dropSame.go": run_lib((a0, a1) => run_loop($dropSame_go(a0, a1)), 2),
  "takeItems.go": run_lib((a0, a1) => run_loop($takeItems_go(a0, nat_in(a1))), 2),
  addItem: run_lib((a0, a1) => run_loop($addItem(a0, a1)), 2),
  "replaceSame.head": run_lib((a0, a1, a2, a3) => run_loop($replaceSame_head(a0, a1, a2, a3)), 4),
  "replaceSame.go": run_lib((a0, a1, a2) => run_loop($replaceSame_go(a0, a1, a2)), 3),
  replaceSame: run_lib((a0, a1, a2) => run_loop($replaceSame(a0, a1, a2)), 3),
  removeSame: run_lib((a0, a1) => run_loop($removeSame(a0, a1)), 2),
  reviewTitle: run_lib(() => str_out(run_loop($reviewTitle())), 0),
  closeLabel: run_lib(() => str_out(run_loop($closeLabel())), 0),
  emptyTitle: run_lib(() => str_out(run_loop($emptyTitle())), 0),
  emptyBody: run_lib(() => str_out(run_loop($emptyBody())), 0),
  countText: run_lib((a0) => str_out(run_loop($countText(nat_in(a0)))), 1),
  "countLine.none": run_lib((a0) => str_out(run_loop($countLine_none(nat_in(a0)))), 1),
  "countLine.some": run_lib((a0, a1, a2) => str_out(run_loop($countLine_some(nat_in(a0), nat_in(a1), a2))), 3),
  "countLine.known": run_lib((a0, a1, a2) => str_out(run_loop($countLine_known(nat_in(a0), nat_in(a1), a2))), 3),
  "countLine.pick": run_lib((a0, a1, a2) => str_out(run_loop($countLine_pick(nat_in(a0), nat_in(a1), a2))), 3),
  countLine: run_lib((a0, a1, a2) => str_out(run_loop($countLine(nat_in(a0), nat_in(a1), a2))), 3),
  pageLabel: run_lib((a0) => str_out(run_loop($pageLabel(nat_in(a0)))), 1),
  "refLine.if": run_lib((a0, a1, a2) => str_out(run_loop($refLine_if(str_in(a0), nat_in(a1), a2))), 3),
  refLine: run_lib((a0, a1) => str_out(run_loop($refLine(str_in(a0), nat_in(a1)))), 2),
  "refOpen.if": run_lib((a0, a1, a2) => str_out(run_loop($refOpen_if(str_in(a0), nat_in(a1), a2))), 3),
  refOpen: run_lib((a0, a1) => str_out(run_loop($refOpen(str_in(a0), nat_in(a1)))), 2),
  questionLabel: run_lib(() => str_out(run_loop($questionLabel())), 0),
  attemptLabel: run_lib(() => str_out(run_loop($attemptLabel())), 0),
  difficultyLabel: run_lib(() => str_out(run_loop($difficultyLabel())), 0),
  dialogTitle: run_lib(() => str_out(run_loop($dialogTitle())), 0),
  saveLabel: run_lib(() => str_out(run_loop($saveLabel())), 0),
  cancelLabel: run_lib(() => str_out(run_loop($cancelLabel())), 0),
  similarLabel: run_lib(() => str_out(run_loop($similarLabel())), 0),
  similarTitle: run_lib(() => str_out(run_loop($similarTitle())), 0),
  redoLabel: run_lib(() => str_out(run_loop($redoLabel())), 0),
  redoTitle: run_lib(() => str_out(run_loop($redoTitle())), 0),
  editLabel: run_lib(() => str_out(run_loop($editLabel())), 0),
  editTitle: run_lib(() => str_out(run_loop($editTitle())), 0),
  removeLabel: run_lib(() => str_out(run_loop($removeLabel())), 0),
  removeTitle: run_lib(() => str_out(run_loop($removeTitle())), 0),
  saveActionLabel: run_lib(() => str_out(run_loop($saveActionLabel())), 0),
  saveActionTitle: run_lib(() => str_out(run_loop($saveActionTitle())), 0),
  gradesTitle: run_lib(() => str_out(run_loop($gradesTitle())), 0),
  allTitle: run_lib(() => str_out(run_loop($allTitle())), 0),
  dueGroupTitle: run_lib(() => str_out(run_loop($dueGroupTitle())), 0),
  laterGroupTitle: run_lib(() => str_out(run_loop($laterGroupTitle())), 0),
  todayKicker: run_lib(() => str_out(run_loop($todayKicker())), 0),
  allDoneKicker: run_lib(() => str_out(run_loop($allDoneKicker())), 0),
  aheadKicker: run_lib(() => str_out(run_loop($aheadKicker())), 0),
  refMissingWarn: run_lib(() => str_out(run_loop($refMissingWarn())), 0),
  refOutsideWarn: run_lib(() => str_out(run_loop($refOutsideWarn())), 0),
  entryId: run_lib((a0) => str_out(run_loop($entryId(a0))), 1),
  entryDue: run_lib((a0) => run_loop($entryDue(a0)), 1),
  keepEntry: run_lib((a0, a1, a2) => run_loop($keepEntry(a0, a1, a2)), 3),
  dueEntries: run_lib((a0) => run_loop($dueEntries(a0)), 1),
  laterEntries: run_lib((a0) => run_loop($laterEntries(a0)), 1),
  countEntries: run_lib((a0) => run_loop($countEntries(a0)), 1),
  firstEntry: run_lib((a0) => run_loop($firstEntry(a0)), 1),
  "findEntry.step": run_lib((a0, a1, a2) => run_loop($findEntry_step(a0, a1, a2)), 3),
  findEntry: run_lib((a0, a1) => run_loop($findEntry(a0, str_in(a1))), 2),
  preferEntry: run_lib((a0, a1) => run_loop($preferEntry(a0, a1)), 2),
  currentEntry: run_lib((a0, a1) => run_loop($currentEntry(a0, str_in(a1))), 2),
  "positionOf.step": run_lib((a0, a1, a2) => run_loop($positionOf_step(a0, nat_in(a1), nat_in(a2))), 3),
  "positionOf.go": run_lib((a0, a1, a2) => run_loop($positionOf_go(a0, str_in(a1), nat_in(a2))), 3),
  positionOf: run_lib((a0, a1) => run_loop($positionOf(a0, str_in(a1))), 2),
  progressShown: run_lib((a0, a1) => run_loop($progressShown(nat_in(a0), nat_in(a1))), 2),
  progressTotal: run_lib((a0, a1) => run_loop($progressTotal(nat_in(a0), nat_in(a1))), 2),
  progressText: run_lib((a0, a1) => str_out(run_loop($progressText(nat_in(a0), nat_in(a1)))), 2),
  gradeWhen: run_lib((a0, a1) => str_out(run_loop($gradeWhen(nat_in(a0), a1))), 2),
  gradeButton: run_lib((a0, a1, a2) => run_loop($gradeButton(str_in(a0), nat_in(a1), a2)), 3),
  gradesRow: run_lib((a0, a1) => run_loop($gradesRow(str_in(a0), nat_in(a1))), 2),
  blank: run_lib((a0) => run_loop($blank(str_in(a0))), 1),
  refNodeFrom: run_lib((a0, a1, a2, a3) => run_loop($refNodeFrom(str_in(a0), nat_in(a1), str_in(a2), str_in(a3))), 4),
  refNodeWhen: run_lib((a0, a1) => run_loop($refNodeWhen(a0, str_in(a1))), 2),
  savedNode: run_lib((a0) => run_loop($savedNode(str_in(a0))), 1),
  metaRow: run_lib((a0, a1, a2) => run_loop($metaRow(a0, str_in(a1), str_in(a2))), 3),
  warnNode: run_lib((a0) => run_loop($warnNode(str_in(a0))), 1),
  noteNode: run_lib((a0, a1, a2) => run_loop($noteNode(str_in(a0), str_in(a1), str_in(a2))), 3),
  attemptLabelFor: run_lib((a0) => str_out(run_loop($attemptLabelFor(a0))), 1),
  refAttemptLabel: run_lib((a0) => str_out(run_loop($refAttemptLabel(a0))), 1),
  notesNode: run_lib((a0, a1, a2) => run_loop($notesNode(str_in(a0), str_in(a1), a2)), 3),
  cardButton: run_lib((a0, a1, a2, a3) => run_loop($cardButton(str_in(a0), str_in(a1), str_in(a2), str_in(a3))), 4),
  cardActions: run_lib((a0) => run_loop($cardActions(str_in(a0))), 1),
  reviewCard: run_lib((a0) => run_loop($reviewCard(a0)), 1),
  progressNode: run_lib((a0, a1) => run_loop($progressNode(nat_in(a0), nat_in(a1))), 2),
  aheadNode: run_lib((a0, a1) => run_loop($aheadNode(str_in(a0), str_in(a1))), 2),
  "aheadKickerFor.pick": run_lib((a0) => str_out(run_loop($aheadKickerFor_pick(a0))), 1),
  "headerFor.pick": run_lib((a0, a1, a2, a3, a4) => run_loop($headerFor_pick(a0, str_in(a1), str_in(a2), a3, nat_in(a4))), 5),
  headerFor: run_lib((a0, a1, a2) => run_loop($headerFor(a0, a1, nat_in(a2))), 3),
  entryInterval: run_lib((a0) => run_loop($entryInterval(a0)), 1),
  gradesWhen: run_lib((a0, a1) => run_loop($gradesWhen(a0, a1)), 2),
  "reviewMain.with": run_lib((a0, a1, a2, a3) => run_loop($reviewMain_with(a0, a1, nat_in(a2), a3)), 4),
  "reviewMain.pick": run_lib((a0, a1, a2, a3) => run_loop($reviewMain_pick(a0, a1, nat_in(a2), a3)), 4),
  "rowSrc.pick": run_lib((a0, a1, a2) => str_out(run_loop($rowSrc_pick(a0, str_in(a1), nat_in(a2)))), 3),
  rowSrc: run_lib((a0, a1, a2) => str_out(run_loop($rowSrc(str_in(a0), nat_in(a1), str_in(a2)))), 3),
  rowNode: run_lib((a0, a1) => run_loop($rowNode(str_in(a0), a1)), 2),
  rowNodes: run_lib((a0, a1) => run_loop($rowNodes(str_in(a0), a1)), 2),
  groupNode: run_lib((a0, a1, a2) => run_loop($groupNode(str_in(a0), str_in(a1), a2)), 3),
  reviewAside: run_lib((a0, a1, a2) => run_loop($reviewAside(a0, str_in(a1), str_in(a2))), 3),
  currentId: run_lib((a0) => str_out(run_loop($currentId(a0))), 1),
  reviewEmpty: run_lib(() => run_loop($reviewEmpty()), 0),
  "reviewBoard.full": run_lib((a0, a1, a2, a3, a4) => run_loop($reviewBoard_full(a0, a1, nat_in(a2), a3, str_in(a4))), 5),
  "reviewBoard.pick": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($reviewBoard_pick(a0, str_in(a1), nat_in(a2), a3, a4, str_in(a5))), 6),
  reviewBoard: run_lib((a0, a1, a2, a3, a4) => run_loop($reviewBoard(a0, str_in(a1), nat_in(a2), a3, str_in(a4))), 5),
  courseNode: run_lib((a0) => run_loop($courseNode(str_in(a0))), 1),
  reviewBar: run_lib((a0, a1, a2, a3) => run_loop($reviewBar(str_in(a0), nat_in(a1), nat_in(a2), a3)), 4),
  reviewQuestionField: run_lib((a0) => run_loop($reviewQuestionField(str_in(a0))), 1),
  reviewAttemptField: run_lib((a0) => run_loop($reviewAttemptField(str_in(a0))), 1),
  reviewDifficultyField: run_lib((a0) => run_loop($reviewDifficultyField(str_in(a0))), 1),
  "refHint.named": run_lib((a0, a1, a2) => str_out(run_loop($refHint_named(str_in(a0), nat_in(a1), a2))), 3),
  "refHint.if": run_lib((a0, a1, a2) => str_out(run_loop($refHint_if(str_in(a0), nat_in(a1), a2))), 3),
  refHint: run_lib((a0) => str_out(run_loop($refHint(a0))), 1),
  reviewDialogActions: run_lib(() => run_loop($reviewDialogActions()), 0),
  reviewDialogChildren: run_lib((a0, a1, a2, a3) => run_loop($reviewDialogChildren(str_in(a0), str_in(a1), str_in(a2), str_in(a3))), 4),
  canFillDraft: run_lib((a0, a1, a2) => run_loop($canFillDraft(a0, a1, a2)), 3),
  draftStatus: run_lib((a0) => run_loop($draftStatus(str_in(a0))), 1),
  proposalEnters: run_lib((a0) => run_loop($proposalEnters(str_in(a0))), 1),
  "proposalNote.wordChar": run_lib((a0) => run_loop($proposalNote_wordChar(str_in(a0))), 1),
  "proposalNote.mapChar": run_lib((a0, a1) => str_out(run_loop($proposalNote_mapChar(str_in(a0), a1))), 2),
  "proposalNote.mapList": run_lib((a0) => run_loop($proposalNote_mapList(a0)), 1),
  "proposalNote.keep": run_lib((a0, a1, a2) => run_loop($proposalNote_keep(str_in(a0), a1, a2)), 3),
  "proposalNote.splitList": run_lib((a0) => run_loop($proposalNote_splitList(a0)), 1),
  "proposalNote.split": run_lib((a0) => run_loop($proposalNote_split(str_in(a0))), 1),
  "proposalNote.words": run_lib((a0) => run_loop($proposalNote_words(str_in(a0))), 1),
  "proposalNote.countWords": run_lib((a0) => run_loop($proposalNote_countWords(str_in(a0))), 1),
  "proposalNote.padded": run_lib((a0) => str_out(run_loop($proposalNote_padded(a0))), 1),
  "proposalNote.found": run_lib((a0, a1) => str_out(run_loop($proposalNote_found(str_in(a0), a1))), 2),
  "proposalNote.two": run_lib((a0, a1, a2, a3) => str_out(run_loop($proposalNote_two(str_in(a0), a1, str_in(a2), a3))), 4),
  proposalNote: run_lib((a0, a1) => str_out(run_loop($proposalNote(str_in(a0), str_in(a1)))), 2)
};
export {
  review_default as default
};
