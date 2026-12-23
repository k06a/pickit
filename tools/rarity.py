#!/usr/bin/env python3
"""How often words are met in texts, for tools/rarity.mjs.

stdin:  {"<language>": ["word", ...], ...}
stdout: {"<language>": [zipf or null, ...], ...}   (the same order)

The numbers come from wordfreq (pip install wordfreq): the Zipf frequency of a word, the base-10 logarithm of how
many times it is met in a billion words (about 7 for "the", 3 for a word met once in a million, 0 when the lists do
not know it). A name of several words is as rare as wordfreq makes it from its words. Chinese and Japanese are
looked up whole, without the tokenizers wordfreq would ask for: null when the list has no such entry.
"""
import json
import math
import sys

import wordfreq

WHOLE = {'zh', 'ja'}  # no spaces between words: an entry of the list or nothing
PLURAL_PENALTY = 0.15  # a word met mostly in the plural ("пинетки", "тефтели") is nearly as familiar as that plural
# Russian words whose guessed plural is a form of another, more common word («веко» → «века» of «век», «шест» →
# «шести» of «шесть», «техник» → «техники» of «техника»): they are counted by their own form only
OTHER_WORD = frozenset("""
    веко темя семя кров шест казан вол чум сет суша поло диско степ графин гало легато плато бэттер пыл погон мука
    мим трус забрало йог троп карьер туша супруг страж
    техник статистик логик тактик энергетик электротехник робототехник генетик динамик эклектик догматик физик
    хиропрактик критик пиротехник математик политик
""".split())


def inflected_forms(w, lang):
    if ' ' in w or '-' in w or len(w) < 3:
        return ()
    if lang == 'ru':
        if w in OTHER_WORD:
            return ()
        if w.endswith(('ка', 'га', 'ха', 'жа', 'ша', 'ща', 'ча')):
            return (w[:-1] + 'и',)
        if w.endswith('а'):
            return (w[:-1] + 'ы',)
        if w.endswith('я'):
            return (w[:-1] + 'и',)
        if w.endswith('ье'):
            return (w[:-2] + 'ья',)
        if w.endswith('о'):
            return (w[:-1] + 'а',)
        return (w + 'ы', w + 'и')
    if lang == 'uk':
        if w.endswith('а'):
            return (w[:-1] + 'и',)
        if w.endswith('я'):
            return (w[:-1] + 'і',)
        return (w + 'и',)
    if lang == 'en':
        if w.endswith('y') and w[-2] not in 'aeiou':
            return (w[:-1] + 'ies',)
        if w.endswith(('s', 'sh', 'ch', 'x', 'z')):
            return (w + 'es',)
        return (w + 's',)
    if lang in ('es', 'pt', 'fr'):
        return (w + 's', w + 'es')
    if lang == 'it':
        if w.endswith('a'):
            return (w[:-1] + 'e',)
        if w.endswith(('o', 'e')):
            return (w[:-1] + 'i',)
    if lang == 'de':
        return (w + 'n', w + 'en', w + 'e')
    return ()


def best_zipf(w, lang):
    base = wordfreq.zipf_frequency(w, lang)
    alts = [wordfreq.zipf_frequency(f, lang) - PLURAL_PENALTY for f in inflected_forms(w, lang)]
    return round(max([base, *alts]), 2)


def main():
    asked = json.load(sys.stdin)
    out = {}
    for lang, words in asked.items():
        if lang in WHOLE:
            known = wordfreq.get_frequency_dict(lang)
            out[lang] = [round(math.log10(known[w]) + 9, 2) if w in known else None for w in words]
        else:
            out[lang] = [best_zipf(w, lang) for w in words]
    json.dump(out, sys.stdout)


if __name__ == '__main__':
    main()
