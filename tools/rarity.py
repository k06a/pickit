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


def main():
    asked = json.load(sys.stdin)
    out = {}
    for lang, words in asked.items():
        if lang in WHOLE:
            known = wordfreq.get_frequency_dict(lang)
            out[lang] = [round(math.log10(known[w]) + 9, 2) if w in known else None for w in words]
        else:
            out[lang] = [wordfreq.zipf_frequency(w, lang) for w in words]
    json.dump(out, sys.stdout)


if __name__ == '__main__':
    main()
