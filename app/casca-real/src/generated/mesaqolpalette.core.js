// GERADO de core/mesaqolpalette.bend por `bun core/build.mjs` — não editar à mão.
// core/mesaqolpalette.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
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
function $starts_go($0, $1, $2) {
  for (;; ) {
    {
      const _hay_0 = $0;
      const _tokens_0 = $1;
      const _found_0 = $2;
      if (_tokens_0.$ === "Nil") {
        return _found_0;
      } else {
        const _h_0 = _tokens_0["head"];
        const _t_0 = _tokens_0["tail"];
        const _x_0 = $$String_starts_with(_hay_0, _h_0);
        $0 = _hay_0;
        $1 = _t_0;
        $2 = _found_0 || _x_0;
        continue;
      }
    }
  }
}
function $starts(_hay_0, _tokens_0) {
  return $starts_go(_hay_0, _tokens_0, false);
}
function $hit_go($0, $1, $2) {
  for (;; ) {
    {
      const _hay_0 = $0;
      const _tokens_0 = $1;
      const _ok_0 = $2;
      if (_tokens_0.$ === "Nil") {
        return _ok_0;
      } else {
        const _h_0 = _tokens_0["head"];
        const _t_0 = _tokens_0["tail"];
        $0 = _hay_0;
        $1 = _t_0;
        $2 = $$Bool_and(_ok_0, string_contains(_hay_0, _h_0));
        continue;
      }
    }
  }
}
function $hit(_hay_0, _tokens_0) {
  return $hit_go(_hay_0, _tokens_0, true);
}
function $score_starts(_startsNow_0) {
  if (_startsNow_0) {
    return 0;
  } else {
    return 1;
  }
}
function $score_matched(_hay_0, _tokens_0, _matched_0) {
  if (!_matched_0) {
    return 2;
  } else {
    return $score_starts($$starts(_hay_0, _tokens_0));
  }
}
function $score(_hay_0, _tokens_0) {
  return $score_matched(_hay_0, _tokens_0, $$hit(_hay_0, _tokens_0));
}
function $segmentView(_s_0) {
  const _text_0 = _s_0["text"];
  const _t_0 = _s_0["matched"];
  if (_t_0) {
    return $view_viewEl("mark", { $: "Nil" }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } });
  } else {
    return $view_viewText(_text_0);
  }
}
function $segmentViews(_xs_0) {
  return $view_viewMap_1(_xs_0);
}
function $iconSlot(_name_0) {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("palette-item-icon"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_name_0), tail: { $: "Nil" } });
}
function $iconNodes(_name_0) {
  return $view_viewWhen($$Bool_not($$String_is_empty(_name_0)), $$iconSlot(_name_0));
}
function $subNodes(_segments_0) {
  if (_segments_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _segments_0["head"];
    const _t_0 = _segments_0["tail"];
    return { $: "Con", head: $$view_viewEl("small", { $: "Nil" }, $$segmentViews({ $: "Con", head: _h_0, tail: _t_0 })), tail: { $: "Nil" } };
  }
}
function $labelNode(_segments_0, _sub_0) {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("label"), tail: { $: "Nil" } }, $$view_viewConcat($$segmentViews(_segments_0), $$subNodes(_sub_0)));
}
function $noteNode(_text_0) {
  return $view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("palette-note"), tail: { $: "Con", head: $$view_attr("tabindex", "-1"), tail: { $: "Con", head: $$view_attrTitle($$msg_msg("palette.note.title")), tail: { $: "Con", head: $$view_attrOn("click", "note"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } });
}
function $noteNodes(_text_0) {
  return $view_viewWhen($$Bool_not($$String_is_empty(_text_0)), $$noteNode(_text_0));
}
function $kbdNode(_text_0) {
  return $view_viewEl("kbd", { $: "Nil" }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } });
}
function $checkNode() {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("palette-check"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText("check"), tail: { $: "Nil" } });
}
function $whenNode_text(_text_0) {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("palette-when"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } });
}
function $trailingNode(_kbd_0, _check_0) {
  if (_check_0) {
    return { $: "Con", head: $$checkNode(), tail: { $: "Nil" } };
  } else {
    return $view_viewWhen($$Bool_not($$String_is_empty(_kbd_0)), $$kbdNode(_kbd_0));
  }
}
function $mouseAttrs(_disabled_0) {
  return $view_attrWhen($$Bool_not(_disabled_0), $$view_attrOn("mousedown", "hold"));
}
function $clickAttrs(_disabled_0) {
  return $view_attrWhen($$Bool_not(_disabled_0), $$view_attrOn("click", "pick"));
}
function $itemAttrs(_id_0, _active_0, _disabled_0, _reason_0) {
  return $view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_classes({ $: "Con", head: $$view_classOn("palette-item", true), tail: { $: "Con", head: $$view_classOn("active", _active_0), tail: { $: "Con", head: $$view_classOn("disabled", _disabled_0), tail: { $: "Nil" } } } }), tail: { $: "Con", head: $$view_attrId(_id_0), tail: { $: "Con", head: $$view_attr("role", "option"), tail: { $: "Con", head: $$view_attrAria("selected", $$view_boolStr(_active_0)), tail: { $: "Nil" } } } } }, tail: { $: "Con", head: $$view_attrWhen(_disabled_0, $$view_attrAria("disabled", "true")), tail: { $: "Con", head: $$view_attrWhen(_disabled_0, $$view_attr("disabled", "")), tail: { $: "Con", head: $$view_attrWhen(_disabled_0, $$view_attrTitle(_reason_0)), tail: { $: "Con", head: $$mouseAttrs(_disabled_0), tail: { $: "Con", head: $$clickAttrs(_disabled_0), tail: { $: "Nil" } } } } } } });
}
function $itemNode(_i_0, _activeId_0) {
  const _id_0 = _i_0["id"];
  const _icon_0 = _i_0["icon"];
  const _segments_0 = _i_0["segments"];
  const _sub_0 = _i_0["sub"];
  const _kbd_0 = _i_0["kbd"];
  const _check_0 = _i_0["check"];
  const _when_0 = _i_0["when"];
  const _note_0 = _i_0["note"];
  const _disabled_0 = _i_0["disabled"];
  const _active_0 = $$String_eq(_id_0, _activeId_0);
  return $view_viewEl("div", $$itemAttrs(_id_0, _active_0, _disabled_0, _when_0), $$view_viewConcat($$view_viewConcat($$iconNodes(_icon_0), { $: "Con", head: $$labelNode(_segments_0, _sub_0), tail: { $: "Nil" } }), $$view_viewConcat($$view_viewConcat($$noteNodes(_note_0), $$view_viewWhen($$Bool_not($$String_is_empty(_when_0)), $$whenNode_text(_when_0))), $$trailingNode(_kbd_0, _check_0))));
}
function $itemNodes_go(_xs_0, _activeId_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$itemNode(_h_0, _activeId_0), tail: $$itemNodes_go(_t_0, _activeId_0) };
  }
}
function $itemNodes(_xs_0, _activeId_0) {
  return $itemNodes_go(_xs_0, _activeId_0);
}
function $sectionNode(_title_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("palette-section"), tail: { $: "Con", head: $$view_attr("role", "presentation"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText(_title_0), tail: { $: "Nil" } });
}
function $sectionHead(_title_0) {
  return $view_viewWhen($$Bool_not($$String_is_empty(_title_0)), $$sectionNode(_title_0));
}
function $sectionSpan(_s_0, _activeId_0) {
  const _title_0 = _s_0["title"];
  const _t_0 = _s_0["items"];
  if (_t_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _t_0["head"];
    const _t_1 = _t_0["tail"];
    return $List_append($$sectionHead(_title_0), $$itemNodes({ $: "Con", head: _h_0, tail: _t_1 }, _activeId_0));
  }
}
function $sectionViews_go(_xs_0, _activeId_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $List_append($$sectionSpan(_h_0, _activeId_0), $$sectionViews_go(_t_0, _activeId_0));
  }
}
function $sectionViews(_xs_0, _activeId_0) {
  return $sectionViews_go(_xs_0, _activeId_0);
}
function $emptyNode(_text_0) {
  return $view_viewWhen($$Bool_not($$String_is_empty(_text_0)), $$view_viewEl("p", { $: "Con", head: $$view_attrClass("palette-empty"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText(_text_0), tail: { $: "Nil" } }));
}
function $listKids(_sections_0, _activeId_0, _empty_0) {
  return $List_append($$emptyNode(_empty_0), $$sectionViews(_sections_0, _activeId_0));
}
function $statusNode() {
  return $view_viewEl("p", { $: "Con", head: $$view_attrClass("palette-status"), tail: { $: "Con", head: $$view_attr("role", "status"), tail: { $: "Con", head: $$view_attrAria("live", "polite"), tail: { $: "Nil" } } } }, { $: "Nil" });
}
function $inputNode(_activeId_0, _query_0) {
  return $view_viewEl("input", $$view_attrConcat({ $: "Con", head: $$view_attrType("text"), tail: { $: "Con", head: $$view_attrClass("palette-input"), tail: { $: "Con", head: $$view_attr("placeholder", $$msg_msg("palette.input.placeholder")), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("palette.input.aria")), tail: { $: "Con", head: $$view_attr("role", "combobox"), tail: { $: "Con", head: $$view_attrAria("expanded", "true"), tail: { $: "Con", head: $$view_attrAria("autocomplete", "list"), tail: { $: "Con", head: $$view_attrAria("controls", "command-palette-list"), tail: { $: "Con", head: $$view_attr("autocomplete", "off"), tail: { $: "Con", head: $$view_attr("spellcheck", "false"), tail: { $: "Con", head: $$view_attr("value", _query_0), tail: { $: "Con", head: $$view_attrOn("input", "filter"), tail: { $: "Con", head: $$view_attrOn("keydown", "key"), tail: { $: "Nil" } } } } } } } } } } } } } }, $$view_attrWhen($$Bool_not($$String_is_empty(_activeId_0)), $$view_attrAria("activedescendant", _activeId_0))), { $: "Nil" });
}
function $fieldNode(_activeId_0, _query_0) {
  return $view_viewEl("label", { $: "Con", head: $$view_attrClass("palette-field-row"), tail: { $: "Nil" } }, { $: "Con", head: $$iconSlot("search"), tail: { $: "Con", head: $$inputNode(_activeId_0, _query_0), tail: { $: "Nil" } } });
}
function $listNode(_sections_0, _activeId_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("palette-list"), tail: { $: "Con", head: $$view_attrId("command-palette-list"), tail: { $: "Con", head: $$view_attr("role", "listbox"), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("palette.list.aria")), tail: { $: "Nil" } } } } }, $$listKids(_sections_0, _activeId_0, ""));
}
function $paletteView(_sections_0, _activeId_0, _query_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrId("command-palette"), tail: { $: "Con", head: $$view_attrClass("palette-backdrop"), tail: { $: "Con", head: $$view_attr("hidden", ""), tail: { $: "Con", head: $$view_attrOn("mousedown", "dim"), tail: { $: "Nil" } } } } }, { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("palette"), tail: { $: "Con", head: $$view_attr("role", "dialog"), tail: { $: "Con", head: $$view_attrAria("modal", "true"), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg("palette.dialog.aria")), tail: { $: "Nil" } } } } }, { $: "Con", head: $$fieldNode(_activeId_0, _query_0), tail: { $: "Con", head: $$statusNode(), tail: { $: "Con", head: $$listNode(_sections_0, _activeId_0), tail: { $: "Nil" } } } }), tail: { $: "Nil" } });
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
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $view_viewMap_1(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$segmentView(_h_0), tail: $$view_viewMap_1(_t_0) };
  }
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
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
function $Char_is_eq(_a_0, _b_0) {
  const _x_0 = char_code(_a_0);
  const _y_0 = char_code(_b_0);
  return _x_0 === _y_0;
}
var $$view_attrGet_go = $view_attrGet_go;
var $$String_eq = $String_eq;
var $$view_boolStr = $view_boolStr;
var $$String_is_empty = $String_is_empty;
var $$view_classNext_on = $view_classNext_on;
var $$view_classValue = $view_classValue;
var $$msg_esc = $msg_esc;
var $$msg_mark = $msg_mark;
var $$msg_sep = $msg_sep;
var $$Char_to_u32 = $Char_to_u32;
var $$msg_escapeChar = $msg_escapeChar;
var $$String_reverse = $String_reverse;
var $$msg_escape = $msg_escape;
var $$msg_escapeParts = $msg_escapeParts;
var $$String_join = $String_join;
var $$String_starts_with = $String_starts_with;
var $$Bool_and = $Bool_and;
var $$starts = $starts;
var $$hit = $hit;
var $$view_viewText = $view_viewText;
var $$view_attrClass = $view_attrClass;
var $$Bool_not = $Bool_not;
var $$iconSlot = $iconSlot;
var $$segmentViews = $segmentViews;
var $$view_viewEl = $view_viewEl;
var $$subNodes = $subNodes;
var $$view_viewConcat = $view_viewConcat;
var $$view_attrType = $view_attrType;
var $$view_attr = $view_attr;
var $$msg_msg = $msg_msg;
var $$view_attrTitle = $view_attrTitle;
var $$view_attrOn = $view_attrOn;
var $$noteNode = $noteNode;
var $$checkNode = $checkNode;
var $$kbdNode = $kbdNode;
var $$view_classOn = $view_classOn;
var $$view_classes = $view_classes;
var $$view_attrId = $view_attrId;
var $$view_attrAria = $view_attrAria;
var $$view_attrWhen = $view_attrWhen;
var $$mouseAttrs = $mouseAttrs;
var $$clickAttrs = $clickAttrs;
var $$itemAttrs = $itemAttrs;
var $$iconNodes = $iconNodes;
var $$labelNode = $labelNode;
var $$noteNodes = $noteNodes;
var $$whenNode_text = $whenNode_text;
var $$view_viewWhen = $view_viewWhen;
var $$trailingNode = $trailingNode;
var $$itemNode = $itemNode;
var $$itemNodes_go = $itemNodes_go;
var $$sectionNode = $sectionNode;
var $$sectionHead = $sectionHead;
var $$itemNodes = $itemNodes;
var $$sectionSpan = $sectionSpan;
var $$sectionViews_go = $sectionViews_go;
var $$emptyNode = $emptyNode;
var $$sectionViews = $sectionViews;
var $$view_attrConcat = $view_attrConcat;
var $$inputNode = $inputNode;
var $$listKids = $listKids;
var $$fieldNode = $fieldNode;
var $$statusNode = $statusNode;
var $$listNode = $listNode;
var $$String_order = $String_order;
var $$List_append = $List_append;
var $$List_concat = $List_concat;
var $$view_viewMap_0 = $view_viewMap_0;
var $$view_asTextI = $view_asTextI;
var $$view_viewMapI_go_0 = $view_viewMapI_go_0;
var $$segmentView = $segmentView;
var $$view_viewMap_1 = $view_viewMap_1;
var $$String_join_go = $String_join_go;
var $$Char_is_eq = $Char_is_eq;
var mesaqolpalette_default = {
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
  "starts.go": run_lib((a0, a1, a2) => run_loop($starts_go(str_in(a0), a1, a2)), 3),
  starts: run_lib((a0, a1) => run_loop($starts(str_in(a0), a1)), 2),
  "hit.go": run_lib((a0, a1, a2) => run_loop($hit_go(str_in(a0), a1, a2)), 3),
  hit: run_lib((a0, a1) => run_loop($hit(str_in(a0), a1)), 2),
  "score.starts": run_lib((a0) => run_loop($score_starts(a0)), 1),
  "score.matched": run_lib((a0, a1, a2) => run_loop($score_matched(str_in(a0), a1, a2)), 3),
  score: run_lib((a0, a1) => run_loop($score(str_in(a0), a1)), 2),
  segmentView: run_lib((a0) => run_loop($segmentView(a0)), 1),
  segmentViews: run_lib((a0) => run_loop($segmentViews(a0)), 1),
  iconSlot: run_lib((a0) => run_loop($iconSlot(str_in(a0))), 1),
  iconNodes: run_lib((a0) => run_loop($iconNodes(str_in(a0))), 1),
  subNodes: run_lib((a0) => run_loop($subNodes(a0)), 1),
  labelNode: run_lib((a0, a1) => run_loop($labelNode(a0, a1)), 2),
  noteNode: run_lib((a0) => run_loop($noteNode(str_in(a0))), 1),
  noteNodes: run_lib((a0) => run_loop($noteNodes(str_in(a0))), 1),
  kbdNode: run_lib((a0) => run_loop($kbdNode(str_in(a0))), 1),
  checkNode: run_lib(() => run_loop($checkNode()), 0),
  "whenNode.text": run_lib((a0) => run_loop($whenNode_text(str_in(a0))), 1),
  trailingNode: run_lib((a0, a1) => run_loop($trailingNode(str_in(a0), a1)), 2),
  mouseAttrs: run_lib((a0) => run_loop($mouseAttrs(a0)), 1),
  clickAttrs: run_lib((a0) => run_loop($clickAttrs(a0)), 1),
  itemAttrs: run_lib((a0, a1, a2, a3) => run_loop($itemAttrs(str_in(a0), a1, a2, str_in(a3))), 4),
  itemNode: run_lib((a0, a1) => run_loop($itemNode(a0, str_in(a1))), 2),
  "itemNodes.go": run_lib((a0, a1) => run_loop($itemNodes_go(a0, str_in(a1))), 2),
  itemNodes: run_lib((a0, a1) => run_loop($itemNodes(a0, str_in(a1))), 2),
  sectionNode: run_lib((a0) => run_loop($sectionNode(str_in(a0))), 1),
  sectionHead: run_lib((a0) => run_loop($sectionHead(str_in(a0))), 1),
  sectionSpan: run_lib((a0, a1) => run_loop($sectionSpan(a0, str_in(a1))), 2),
  "sectionViews.go": run_lib((a0, a1) => run_loop($sectionViews_go(a0, str_in(a1))), 2),
  sectionViews: run_lib((a0, a1) => run_loop($sectionViews(a0, str_in(a1))), 2),
  emptyNode: run_lib((a0) => run_loop($emptyNode(str_in(a0))), 1),
  listKids: run_lib((a0, a1, a2) => run_loop($listKids(a0, str_in(a1), str_in(a2))), 3),
  statusNode: run_lib(() => run_loop($statusNode()), 0),
  inputNode: run_lib((a0, a1) => run_loop($inputNode(str_in(a0), str_in(a1))), 2),
  fieldNode: run_lib((a0, a1) => run_loop($fieldNode(str_in(a0), str_in(a1))), 2),
  listNode: run_lib((a0, a1) => run_loop($listNode(a0, str_in(a1))), 2),
  paletteView: run_lib((a0, a1, a2) => run_loop($paletteView(a0, str_in(a1), str_in(a2))), 3)
};
export {
  mesaqolpalette_default as default
};
