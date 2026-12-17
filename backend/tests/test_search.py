"""How search terms are understood (words, phone numbers, amounts) and turned into filters."""

from app.services._query import add_conditions, parse_search, word_groups


def test_words_all_must_match_in_any_order():
    s = parse_search("  Ramesh   reddy ")
    assert s.words == ["Ramesh", "reddy"]
    assert word_groups(s, ["full_name", "area"]) == [
        "or(full_name.ilike.*Ramesh*,area.ilike.*Ramesh*)",
        "or(full_name.ilike.*reddy*,area.ilike.*reddy*)",
    ]


def test_one_word_is_one_condition():
    assert word_groups(parse_search("tent"), ["title", "vendor"]) == ["or(title.ilike.*tent*,vendor.ilike.*tent*)"]


def test_phone_typed_any_way():
    for typed in ("+91 98480 12345", "098480-12345", "9848012345", "919848012345", "(98480) 12345"):
        assert parse_search(typed).phone == "9848012345", typed
    assert parse_search("98480").phone == "98480"  # part of a number
    assert parse_search("ramesh 98480").phone is None  # words, not a number


def test_amounts():
    assert parse_search("500").amount_paise == 50000
    assert parse_search("₹5,000").amount_paise == 500000
    assert parse_search("1,00,000").amount_paise == 10000000
    assert parse_search("Rs. 250.50").amount_paise == 25050
    assert parse_search("2500/-").amount_paise == 250000
    assert parse_search("9848012345").amount_paise is None  # too big: a phone number
    assert parse_search("tent 500").amount_paise is None


def test_number_matches_amount_or_text():
    groups = word_groups(parse_search("500"), ["title"], amount_column="amount_paise")
    assert groups == ["or(amount_paise.eq.50000,title.ilike.*500*)"]


def test_extra_alternatives_with_many_words():
    groups = word_groups(parse_search("ramesh reddy"), ["reference"], extra=["donor_id.in.(a,b)"])
    assert groups == ["or(donor_id.in.(a,b),and(or(reference.ilike.*ramesh*),or(reference.ilike.*reddy*)))"]


def test_filter_syntax_is_stripped():
    assert parse_search("a,b(c)*d:e'f\"g%h").text == "a b c d e f g h"


def test_nothing_to_search():
    assert parse_search(None) is None
    assert parse_search("  ,() ") is None


def test_words_are_capped_and_deduplicated():
    assert parse_search("a b a c d e f g").words == ["a", "b", "c", "d", "e"]


def test_add_conditions_keeps_date_range():
    params = {"and": "(collected_on.gte.2026-09-01,collected_on.lte.2026-09-30)"}
    add_conditions(params, ["or(x.eq.1)"])
    assert params["and"] == "(collected_on.gte.2026-09-01,collected_on.lte.2026-09-30,or(x.eq.1))"
    fresh = {}
    add_conditions(fresh, ["or(a.eq.1)", "or(b.eq.2)"])
    assert fresh["and"] == "(or(a.eq.1),or(b.eq.2))"
