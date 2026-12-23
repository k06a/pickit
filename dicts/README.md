# PICKIT dictionaries

Words for a family word-explaining game ("Hat"): one player explains the word on a card, the others guess.
Everything is UTF-8.

## Files

- `<group>/<theme>/<age>.csv` — the concepts of one theme for one age. Example: `world/animals/7.csv`.
- `themes.json` — the groups, themes and ages (what belongs to a theme is its `scope`). A new theme or group needs an entry here.
- `rejected.txt` — words the editors turned down, one per line; they are never added again. Keep it.
- `rarity-by-hand.csv` — the rarity numbers an editor set by hand (`cell,en,ru,rarity`); see Rarity below.
- `README.md` — this description.

## A dictionary file

CSV with a header; fields with a comma or a quote are quoted the usual way ("" for a quote). Columns:

`en,ru,es,fr,pt,it,de,uk,be,tr,id,fil,zh,ja,ko,vi,th,ar,fa,ur,sw,bn,hi,mr,pa,ta,te,yue,ha,gu,yo,kn,pl,ml,uz,am,my,ps,om,or,ms,ig,nl,ku,ro,az,km,rarity`

One row is one concept, the same thing named in every language. A cell of a language holds:

- the word — a noun in its dictionary form, lowercase unless the language needs a capital (German nouns);
- `-` — the language has no word or usual short name for this concept (untranslatable). Final: do not translate;
- `?` — not translated yet. Fill it in.

The game draws a concept only when it has a word in every card language the players chose; `-` and `?`
are both skipped. Rows are sorted by the English word. `en`, the first column, is always filled and identifies the
concept inside a file; `ru` may be `?` (a concept that came without a Russian word) or `-` (Russian has no short
name for it).

## Rarity

The last column, `rarity`, is a number of the concept, not a word: from 0 (the most common words of a language:
"time", "year", "house") to 100 (a word no corpus knows), or `?` until it is counted. «мама» is 13, «кошка» 30,
«вилка» 48, «катакомбы» 62, «эпистемология» 69, «спагеттификация» 94. The game cuts the concepts into twenty bands
of about the same size by this number and groups them into five levels of difficulty: everyday (up to 44), familiar
(45–55), uncommon (56–66), rare (67–75) and exotic (76 and more). The difficulty slider of the decks screen leaves
out the levels the players do not want: the rare words for an easier game, the common ones for a harder one. By
default the exotic words are out: none of the words for 7+, 3% for 10+, 6% for 13+, 14% for 16+ and half of the
words for 25+.

`node tools/rarity.mjs` counts it for the rows that have `?` (`--all` for every row; it needs python3 with
`pip install "wordfreq[cjk]"`). The number comes from how often the word is met in texts in fifteen languages (en, ru, es, fr, pt, it,
de, uk, ar, zh, ja, tr, id, ko, pl), brought to one scale; Russian is half of the answer. How exactly is written at
the top of `tools/rarity.mjs`. In the 7+ files a word the corpora know stops at 74, below the exotic level.

It is a measure of written texts: a household word a child knows («прищепка», «точилка») reads rarer than it
feels. Such a number is set by hand: write it into the row and add the row to `rarity-by-hand.csv`
(`home.7,clothespin,прищепка,52`). A row listed there keeps its number when everything is counted again; a number
changed in the row alone is lost at the next `--all`. A test checks that the two agree.

A row that still has `?` is played as if it were as rare as the middle of its file.

## Rules for a word

- One concept sits in one file only: the theme it fits best and the youngest age that would know it.
- Russian: a noun, no hyphens; one word, or a firmly established name of two words («зубная щётка», «почтовый
  ящик») when that is what the thing is called. Each word at most 10 letters for 7+, 16 for 10+…16+, 20 for 25+.
  English: at most two words. Other languages: one word, or the shortest usual name; an established name of two
  words is a word, not a reason for a dash.
- No proper names, countries, brands, rude or frightening words, nothing a family would not explain at the table.
- The everyday word a native speaker of that age uses; never a transliteration of another language.

## Ages

- `7` (7+) — early school age: reads, thinks concretely; everyday things a child can see or do
- `10` (10+) — preteens, the end of primary school
- `13` (13+) — teenagers: abstract ideas appear
- `16` (16+) — older teens and adults
- `25` (25+) — adults: university and philosophy terms

## Groups and themes

### world — The world around us (Мир вокруг)

- `nature` — Природа; ages 7+ 10+ 13+ 16+ 25+. weather, landscapes, natural phenomena, seasons, ecology (animals and plants have their own themes)
- `animals` — Животные; ages 7+ 10+ 13+ 16+ 25+. animals, birds, fish, insects, their bodies, homes, behaviour and life
- `plants` — Растения и сад; ages 7+ 10+ 13+ 16+ 25+. trees, flowers, grasses, mushrooms, parts of plants, how plants grow, gardens, fields and growing crops (fruit and vegetables as food stay in food)
- `food` — Еда; ages 7+ 10+ 13+ 16+ 25+. foods, dishes, drinks, cooking, tastes, kitchen
- `body` — Тело и здоровье; ages 7+ 10+ 13+ 16+ 25+. body parts, organs, senses, hygiene, sleep, physical states, movement (illnesses, doctors and medicines have their own theme)
- `medicine` — Медицина; ages 7+ 10+ 13+ 16+ 25+. doctors, hospitals, symptoms, illnesses, treatments, medicines, vaccines, surgery, medical devices and care
- `space` — Космос и мироздание; ages 7+ 10+ 13+ 16+ 25+. sky, planets, stars, the universe, time, life, the big questions
- `earth` — Земля и климат; ages 10+ 13+ 16+ 25+. geography without proper names, landforms, geology, oceans, climate and weather systems, the planet as a whole
- `materials` — Материалы и вещества; ages 7+ 10+ 13+ 16+ 25+. what things are made of: wood, metals, stone, glass, plastics, leather, fibres; building materials, minerals and gems, fuels, chemical elements and substances (fabrics stay in clothes)

### close — Home and loved ones (Дом и близкие)

- `home` — Дом и вещи; ages 7+ 10+ 13+ 16+ 25+. housing, furniture, dishes, clothes, tools, household items and chores
- `clothes` — Одежда и мода; ages 7+ 10+ 13+ 16+ 25+. clothes, shoes, accessories, fabrics, sewing, fashion and style
- `family` — Семья и праздники; ages 7+ 10+ 13+ 16+ 25+. family members and roles, generations, holidays, traditions, rituals, celebrations
- `feelings` — Чувства и отношения; ages 7+ 10+ 13+ 16+ 25+. emotions, moods, friendship, relationships, care, conflicts and reconciliation (characters have their own theme)
- `people` — Люди и характеры; ages 7+ 10+ 13+ 16+ 25+. kinds of people by character, behaviour and looks (chatterbox, slowpoke, show-off, dreamer), temperaments, character traits
- `fairy` — Сказки и магия; ages 7+ 10+ 13+ 16+ 25+. fairy-tale creatures and characters, magic objects, spells, myths and legends

### play — Play and adventure (Игра и приключения)

- `sport` — Спорт и игры; ages 7+ 10+ 13+ 16+ 25+. sports, athletes, equipment, competitions, training (games and toys have their own theme)
- `games` — Игры и хобби; ages 7+ 10+ 13+ 16+ 25+. games, toys, puzzles, board and card games, hobbies, collecting, crafts for fun
- `adventure` — Приключения и герои; ages 7+ 10+ 13+ 16+ 25+. heroes, explorers, pirates, knights, treasure, expeditions, quests, survival, courage
- `city` — Город и путешествия; ages 7+ 10+ 13+ 16+ 25+. the city, streets and squares, buildings, shops, travel and tourism, geography without proper names (transport has its own theme)
- `transport` — Транспорт; ages 7+ 10+ 13+ 16+ 25+. vehicles of every kind (cars, trains, ships, aircraft, bikes), their parts, drivers and passengers, roads and traffic, stations, ports and airports
- `art` — Искусство и творчество; ages 7+ 10+ 13+ 16+ 25+. drawing and painting, theatre, literature, crafts, creativity (cinema and music have their own themes)
- `cinema` — Кино; ages 7+ 10+ 13+ 16+ 25+. cinema, movies, animation, cartoons, actors, directors, shooting, editing, genres, cinema halls
- `music` — Музыка; ages 7+ 10+ 13+ 16+ 25+. musical instruments, sounds, singing, dance, genres without names, concerts, music theory

### society — Society (Общество)

- `jobs` — Профессии и работа; ages 7+ 10+ 13+ 16+ 25+. professions, workplaces, tools of trades, roles at work, careers
- `school` — Школа и учёба; ages 7+ 10+ 13+ 16+ 25+. school, classroom things, subjects, studying, exams, university, learning itself
- `money` — Деньги и экономика; ages 10+ 13+ 16+ 25+. money, shopping, trade, business, economy, finance
- `law` — Закон и порядок; ages 10+ 13+ 16+ 25+. rules, laws, courts, police, the state and its institutions, rights and duties — neutral, no politics
- `history` — История и культура; ages 10+ 13+ 16+ 25+. eras and everyday life of the past, archaeology, civilizations, culture and heritage
- `media` — Медиа и общение; ages 10+ 13+ 16+ 25+. news, journalism, advertising, social media, communication channels, the internet as media

### mind — Knowledge and thinking (Знания и мышление)

- `science` — Наука; ages 10+ 13+ 16+ 25+. physics, chemistry, biology, mathematics, the scientific method
- `math` — Математика; ages 7+ 10+ 13+ 16+ 25+. numbers, shapes, measurement, operations, geometry, probability, mathematical ideas
- `tech` — Техника и цифровой мир; ages 7+ 10+ 13+ 16+ 25+. machines, devices, inventions, computers, the internet, software, robots
- `systems` — Системы и связи; ages 10+ 13+ 16+ 25+. how things are connected: causes and effects, cycles, feedback, constraints, trade-offs, risk, incentives, resilience, growth and limits
- `mind` — Мышление и логика; ages 10+ 13+ 16+ 25+. logic, proof, memory and attention, thinking errors, debate and arguments, ideas of philosophy and of the scientific method
- `values` — Ценности и этика; ages 10+ 13+ 16+ 25+. virtues and values, ethics, justice, freedom, responsibility, dignity, ideas of the good life
- `language` — Язык и слова; ages 10+ 13+ 16+ 25+. letters, words, grammar, speech, writing, translation, rhetoric, how language works

## Languages

| column | language |
|---|---|
| en | English |
| ru | Russian |
| es | Spanish |
| fr | French |
| pt | Portuguese (Brazil) |
| it | Italian |
| de | German |
| uk | Ukrainian |
| be | Belarusian |
| tr | Turkish |
| id | Indonesian |
| fil | Filipino (Tagalog) |
| zh | Chinese (Simplified) |
| ja | Japanese |
| ko | Korean |
| vi | Vietnamese |
| th | Thai |
| ar | Arabic (Modern Standard) |
| fa | Persian |
| ur | Urdu |
| sw | Swahili |
| bn | Bengali |
| hi | Hindi |
| mr | Marathi |
| pa | Punjabi (Gurmukhi) |
| ta | Tamil |
| te | Telugu |
| yue | Cantonese (Traditional) |
| ha | Hausa |
| gu | Gujarati |
| yo | Yoruba |
| kn | Kannada |
| pl | Polish |
| ml | Malayalam |
| uz | Uzbek |
| am | Amharic |
| my | Burmese |
| ps | Pashto |
| om | Oromo |
| or | Odia |
| ms | Malay |
| ig | Igbo |
| nl | Dutch |
| ku | Kurdish (Kurmanji) |
| ro | Romanian |
| az | Azerbaijani |
| km | Khmer |

## Editing

- Add rows for new concepts and fill `?` cells in the existing rows. A new concept needs at least `en`; put `?` in
  the languages you do not have and in `rarity`. Never leave a cell empty.
- Keep the header and all 48 columns in every row, the folder and file names, UTF-8 and the comma as the separator
  (Excel tends to change both when saving).
- To move a concept to another theme or age, move its whole row: the translations and the rarity travel with it.
- Check the result: `npm run lint`, then `node tools/build.mjs`.
