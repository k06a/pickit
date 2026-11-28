# Builds design/yellow.html: the proposed "yellow" (self-explaining, low-noise) redesign.
# Reuses the styles and helpers of build_sketches.py.  Run: python3 design/build_yellow.py
import importlib.util, os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('sk', os.path.join(HERE, 'build_sketches.py'))
sk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sk)  # also rebuilds sketches.html (idempotent)
OUT = os.path.join(HERE, 'yellow.html')

B2 = '<span class="b2"><i>&#x1F514;</i><i>&#x1F514;</i></span>'
E = dict(sk.E, BELL2=B2, LOOP='&#x1F501;')
def em(k, cls='e'): return f'<i class="{cls}">{E[k]}</i>'
top, role, roles, card, SND, PAUSEBTN, BACK, SP, HATSVG = sk.top, sk.role, sk.roles, sk.card, sk.SND, sk.PAUSEBTN, sk.BACK, sk.SP, sk.HATSVG

CSS = sk.CSS + r'''
/* ---------- the turn ribbon: the whole turn as one line ---------- */
.rib{position:relative;margin-top:22px;height:14px;border-radius:7px;background:var(--card);display:flex;gap:2px;padding:2px;align-items:stretch}
.rib .g{background:var(--green);border-radius:5px 2px 2px 5px}
.rib .o{background:var(--orange);border-radius:2px 5px 5px 2px}
.rib .o.pulse{box-shadow:0 0 0 3px rgba(184,84,10,.45)}
.rib .past{position:absolute;left:2px;top:2px;bottom:2px;background:rgba(255,253,247,.62);border-radius:5px}
.rib .cur{position:absolute;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#fff;border:3px solid var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.3)}
.rib .stop{position:absolute;right:-8px;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:50%;background:#E9DFC9;border:2px solid var(--card)}
.rib .stop.on{background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.55)}
.rib .mk{position:absolute;top:-22px;font-size:15px;line-height:1;transform:translateX(-50%);font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;white-space:nowrap}
.band.grey .rib,.dark .band.grey .rib{background:#F7F1E3}
.band.grey .rib .g{background:#8C8473}
.band.grey .rib .o{background:#B3A890}
.band .clock small{font-size:14px;font-weight:700;margin-left:6px;opacity:.85}

/* ---------- legend of the turn ---------- */
.legend3{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:4px;align-items:center;flex:none}
.legend3 .lc{border-radius:12px;padding:6px 4px;text-align:center;font-size:12.5px;font-weight:800;line-height:1.2;color:#fff}
.legend3 .lc .e{font-size:17px}
.legend3 .lc.g{background:var(--green)} .legend3 .lc.o{background:var(--orange)} .legend3 .lc.r{background:var(--red)}
.legend3 .sg{font-size:13px;font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;text-align:center;line-height:1}
.legend3.two{grid-template-columns:1fr auto 1fr}

/* ---------- handoff ---------- */
.hatn{position:relative;width:120px;height:90px;flex:none;margin:0 auto}
.hatn svg{width:100%;height:100%}
.hatn b{position:absolute;left:0;right:0;top:63%;text-align:center;font-size:17px;font-weight:900;color:var(--ink)}
.answer{text-align:center;font-size:17px;font-weight:700;flex:none;color:#C4BAA6}
.answer b{color:var(--bg);font-size:24px;font-weight:900;letter-spacing:.03em}
.answer .e{font-size:22px;vertical-align:-3px}
.ruleline{text-align:center;font-size:14px;color:#C4BAA6;flex:none}
.ruleline .e{font-size:16px;vertical-align:-2px}

/* ---------- consequences ---------- */
.cons{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;font-size:14.5px;font-weight:700;background:var(--card);border:2px solid var(--line);border-radius:14px;padding:8px 10px;flex:none}
.cons span{white-space:nowrap}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:2px}
.dot.g{background:var(--green)} .dot.o{background:var(--orange)}

/* ---------- players in a circle ---------- */
.lhead{font-size:14px;font-weight:800;color:var(--muted);flex:none;display:flex;justify-content:space-between}
.circlelist{position:relative;display:flex;flex-direction:column;gap:8px;flex:none}
.circlelist::before{content:"";position:absolute;left:14px;top:26px;bottom:34px;border-left:2px dashed #CDBF9F}
.circlelist .prow>i{position:relative;z-index:1;background:var(--bg);border-radius:50%;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:2px solid #CDBF9F;font-size:14px}
.backto{font-size:13px;font-weight:800;color:var(--muted);padding-left:4px;flex:none}

/* ---------- round chips on the turn summary ---------- */
.round{background:var(--card);border:2px solid var(--line);border-radius:16px;padding:10px;flex:none;display:flex;flex-direction:column;gap:8px}
.round h4{font-size:12.5px;letter-spacing:.08em;color:var(--muted);font-weight:800}
.rchips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.rc{border-radius:999px;padding:6px 12px;font-size:14.5px;font-weight:800;border:2px solid var(--line);background:#fff;display:flex;align-items:center;gap:4px}
.rc.done{opacity:.45}
.rc.next{background:var(--gold);border-color:var(--ink)}
.rc.ans{border-color:var(--green);background:var(--green-bg)}
.rc .e{font-size:16px}
.role.nx{background:#FCEBC0;border-color:var(--gold-d)} .role.nx .st{color:var(--ink)}
.role.na{background:var(--green-bg);border-color:var(--green)} .role.na .st{color:var(--green)}
.track{display:flex;align-items:center;gap:3px;flex-wrap:wrap;font-size:13px;font-weight:800}
.track b{color:var(--ink);font-weight:900}
.tk{padding:3px 8px;border-radius:999px;border:2px solid var(--ink);background:#fff}
.tk.done{border-color:var(--green);color:var(--green);background:var(--green-bg)}
.tk.next{background:var(--gold)}
.trk{font-size:12.5px;color:var(--muted);font-weight:700}
.arrow{font-weight:900;color:var(--muted)}

/* ---------- start: quiet secondary row ---------- */
.saves{height:172px;overflow:hidden;display:flex;flex-direction:column;gap:8px;flex:none;-webkit-mask-image:linear-gradient(#000 80%,transparent);mask-image:linear-gradient(#000 80%,transparent)}
.sv{flex:none;min-height:64px;border-radius:18px;border:2.5px solid var(--ink);background:var(--card);display:flex;flex-direction:column;justify-content:center;padding:6px 14px;box-shadow:0 4px 0 rgba(20,18,26,.18)}
.sv b{font-size:16px;font-weight:800;letter-spacing:.02em}
.sv small{font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sv.go{background:var(--ink);color:var(--bg)} .sv.go small{color:#C4BAA6}
.quiet{display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:none}
.quiet .btn{min-height:48px;font-size:15px;border-radius:16px;box-shadow:none;border-width:2px}
.btn.outline{background:transparent;border:2.5px dashed var(--ink);box-shadow:none}

/* ---------- rules as a loop ---------- */
.conn{text-align:center;font-size:13px;font-weight:800;color:var(--muted);line-height:1;flex:none;margin:-2px 0}
.conn .e{font-size:16px}
.step.k{background:var(--ink);color:var(--bg);border-color:#5E5546}
.step .pair2{font-size:18px;margin-left:4px}
.loop{display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:800;color:var(--muted);flex:none}

/* ---------- sign sheet ---------- */
.sheetrow{display:grid;grid-template-columns:54px 1fr;gap:10px;align-items:center;background:var(--card);border:2px solid var(--line);border-radius:14px;padding:8px 10px;flex:none;font-size:14px;line-height:1.3}
.sheetrow .sw{height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:22px}
.sheetrow b{display:block;font-size:14.5px}
.sw.g{background:var(--green)} .sw.o{background:var(--orange)} .sw.r{background:var(--red)} .sw.k{background:var(--ink)} .sw.gold{background:var(--gold)} .sw.n{background:none}
.empty{width:40px;height:38px}
.tr .turns{display:block;font-size:11.5px;font-weight:700;color:var(--muted)}
.tr b{line-height:1.1}
.fair{font-size:13px;color:var(--muted);text-align:center;flex:none}
.b2{display:inline-flex;align-items:center;font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif}
.b2 i{font-style:normal;display:inline-block}
.b2 i:first-child{transform:rotate(-14deg)}
.b2 i+i{margin-left:-.28em;transform:translate(0,.06em) rotate(14deg)}
.dark .wordcard.closed,.dark .btn.ghost{color:var(--ink)}
.circle .hatn{width:74%;height:56%}
.circle .hatn svg{width:100%;height:100%}
.rib .mk.end{transform:translateX(-80%)}
.step>.e.b2{font-size:15px;white-space:nowrap;letter-spacing:-3px}
'''

MAIN, EXTRA = 60, 10
def ribbon(pos, extra=EXTRA, main=MAIN, pulse=False, stop_on=False):
    """pos = seconds elapsed in the whole turn; the cursor and the faded past part show it."""
    total = main + extra
    p = min(1, pos / total) * 100
    o = f'<i class="o{" pulse" if pulse else ""}" style="flex:{extra}"></i>' if extra else ''
    marks = (f'<span class="mk" style="left:{main / total * 100:.1f}%">&#x1F514;</span>' if extra else '') + '<span class="mk end" style="left:100%">' + B2 + '</span>'
    return (f'<div class="rib"><i class="g" style="flex:{main}"></i>{o}'
            f'<span class="past" style="width:calc({p:.1f}% - 4px)"></span>{marks}'
            f'<span class="stop{" on" if stop_on else ""}"></span><span class="cur" style="left:{p:.1f}%"></span></div>')
def band(color, emo, title, clock, pos, extra_cls='', **kw):
    return (f'<div class="band {color} {extra_cls}"><div class="band-row"><div class="band-t">{em(emo)}<span>{title}</span></div>'
            f'<div class="clock">{clock}</div></div>{ribbon(pos, **kw)}</div>')
def legend(extra=EXTRA, main=MAIN):
    if not extra:
        return (f'<div class="legend3 two"><div class="lc g">{em("SPEAK")}{em("HAND")}<br>{main} с</div>'
                f'<span class="sg">' + B2 + '</span><div class="lc r">{em("ZIP")}{em("ZIP")}<br>да / нет?</div></div>')
    return (f'<div class="legend3"><div class="lc g">{em("SPEAK")}{em("HAND")}<br>{main} с</div><span class="sg">&#x1F514;</span>'
            f'<div class="lc o">{em("ZIP")}{em("HAND")}<br>{extra} с</div><span class="sg">' + B2 + '</span>'
            f'<div class="lc r">{em("ZIP")}{em("ZIP")}<br>да / нет?</div></div>')
def hatn(n): return f'<div class="hatn">{HATSVG}<b>{n}</b></div>'

screens = []
def S(title, desc, body, cls=''):
    screens.append((title, desc, body, cls))

# 0 Sign sheet: the visual language in one place
S('Словарь знаков', 'Один знак — одно значение на всех экранах. Это лист для вас, не экран игры: в игре те же знаки объясняют себя сами, без подсказок.',
  top(SP, 'Знаки PICKIT') +
  f'<div class="band green"><div class="band-row"><div class="band-t">{em("SPEAK")}<span>ЛЕНТА ХОДА</span></div><div class="clock">0:42</div></div>{ribbon(18)}</div>'
  '<p class="fnote">Весь ход — одна лента: зелёное — объясняй, 🔔 — сигнал, оранжевое — только ответ, 🔔🔔 — время вышло. Кружок — «мы здесь», пройденное бледнеет.</p>'
  f'<div class="sheetrow"><span class="sw g">{em("SPEAK")}</span><div><b>Зелёный — объясняй</b>🗣️ говорит, 🙋 отвечает</div></div>'
  f'<div class="sheetrow"><span class="sw o">{em("ZIP")}</span><div><b>Оранжевый — тихо, только ответ</b>🤐 молчит, 🙋 ещё отвечает</div></div>'
  f'<div class="sheetrow"><span class="sw r">{em("BELL2")}</span><div><b>Красный — время вышло</b>🤐🤐 все молчат, отмечаем «успели?»</div></div>'
  f'<div class="sheetrow"><span class="sw k">{em("PAUSE")}</span><div><b>Тёмный — время стоит, слово скрыто</b>передача телефона и пауза</div></div>'
  f'<div class="sheetrow"><span class="sw gold">✓</span><div><b>Золотой — выбрано, моё</b>чипы, теги, следующий игрок</div></div>')

# 1 Start with saves: one main action, quiet secondary row
S('Старт', '«Новая игра» — сверху. Ниже — список сохранений: незаконченные игры (▶ продолжить) и прошлые составы (↻ повторить). Видно не больше 2,5 пункта — край третьего показывает, что список листается. Любой пункт смахивается влево, чтобы удалить (с «Вернуть»).',
  sk.start_top('ru') +
  '<div class="grow col"><svg class="hat-xl"><use href="#hat"/></svg><h2 class="logo">PICKIT</h2><p class="tag">Вытяни. Объясни. Пойми.</p></div>'
  '<button class="btn ink">НОВАЯ ИГРА</button>'
  '<div class="lbl">Сохранённые</div>'
  '<div class="saves">'
  '<div class="sv go"><b>▶ ПРОДОЛЖИТЬ</b><small>ход 6 · в шляпе 28 · Маша, Петя, Оля, Папа</small></div>'
  '<div class="sv"><b>↻ ПОВТОРИТЬ</b><small>Маша, Петя, Оля, Папа · 13 словарей · 40 слов</small></div>'
  '<div class="sv"><b>↻ ПОВТОРИТЬ</b><small>Аня, Боря, Вика · 4 словаря · 20 слов</small></div>'
  '<div class="sv"><b>↻ ПОВТОРИТЬ</b><small>Бабушка, Лиза, Тимур · 6 словарей · 30 слов</small></div>'
  '</div><a class="linkc">Как играть</a>')

# 2 Start, first run
S('Старт: первый раз', 'Сохранений нет — одна большая кнопка «Новая игра», а «Как играть» рядом с честной оценкой: 1 минута. Никаких всплывающих окон.',
  sk.start_top('ru') +
  '<div class="grow col"><svg class="hat-xl"><use href="#hat"/></svg><h2 class="logo">PICKIT</h2><p class="tag">Вытяни. Объясни. Пойми.</p></div>'
  '<button class="btn ink">НОВАЯ ИГРА</button>'
  '<button class="btn outline">КАК ИГРАТЬ<small>1 минута</small></button>')

# 3 Players: the circle is visible in the structure of the list
def prow(i, n):
    cls = 'inp' if n else 'inp ph'
    return f'<div class="prow"><i>{i}</i><span class="{cls}">{n or f"Игрок {i}"}</span><em>✕</em></div>'
tags = ''.join(f'<span class="ntag{" on" if n in ("Маша", "Петя", "Оля", "Папа") else ""}"><span class="tx">{n}</span><span class="xx">✕</span></span>' for n in sk.MEMORY)
S('Игроки', 'Правило «телефон идёт к соседу» видно по самому списку: номера связаны пунктиром, после последнего — снова первый. Абзац с объяснением больше не нужен, кнопки «Перемешать» нет — порядок задаёт рассадка. Подвал честный: не обещает, что каждый объяснит каждому.',
  top(BACK, 'Кто играет?', 'шаг 1 из 3') +
  '<div class="lhead"><span>По кругу, как сидите ↻</span></div>'
  '<div class="circlelist">' + ''.join(prow(i, n) for i, n in enumerate(['Маша', 'Петя', 'Оля', 'Папа'], 1)) + '</div>'
  '<p class="backto">↩ после 4 — снова 1</p>'
  '<button class="btn sm ghost">+ Добавить</button>'
  '<div class="lbl">Знакомые имена</div>'
  f'<div class="tags">{tags}</div>'
  '<div class="grow"></div><p class="fnote">4 игрока · телефон идёт по кругу</p>'
  '<button class="btn ink">ДАЛЕЕ: СЛОВАРИ →</button>')

# Proposed theme taxonomy: 5 meaning groups x 4 themes, balanced across Spiral Dynamics levels
SD = {'beige': '#C9B48A', 'purple': '#8E5CC2', 'red': '#D2453C', 'blue': '#3B6FD8', 'orange': '#E8892B', 'green': '#2E9B57', 'yellow': '#E6C02A', 'turq': '#2BB3B1'}
SD_RU = {'beige': 'бежевый', 'purple': 'фиолетовый', 'red': 'красный', 'blue': 'синий', 'orange': 'оранжевый', 'green': 'зелёный', 'yellow': 'жёлтый', 'turq': 'бирюзовый'}
GROUPS = [
  ('&#x1F30D;', 'Мир вокруг', [('&#x1F33F;', 'Природа', 'beige', 'животные, растения, погода, экология'), ('&#x1F372;', 'Еда', 'beige', 'продукты, блюда, кухня'), ('&#x1F4AA;', 'Тело', 'beige', 'тело, здоровье, чувства-ощущения'), ('&#x1F30C;', 'Космос', 'turq', 'вселенная, время, жизнь, мироздание')]),
  ('&#x1F3E1;', 'Дом и близкие', [('&#x1F3E0;', 'Дом', 'purple', 'жильё, вещи, быт'), ('&#x1F46A;', 'Семья', 'purple', 'семья, праздники, традиции'), ('&#x1F49E;', 'Чувства', 'green', 'эмоции, отношения, дружба'), ('&#x1F9DA;', 'Сказки', 'purple', 'сказочные существа, магия, мифы')]),
  ('&#x1F3B2;', 'Игра и приключения', [('&#x26BD;', 'Спорт', 'red', 'спорт, игры, игрушки'), ('&#x1F9ED;', 'Приключения', 'red', 'герои, пираты, путешественники, клады'), ('&#x1F68C;', 'Город', 'orange', 'транспорт, город, путешествия'), ('&#x1F3A8;', 'Искусство', 'green', 'музыка, рисование, театр, кино')]),
  ('&#x1F3DB;&#xFE0F;', 'Общество', [('&#x1F477;', 'Профессии', 'blue', 'работа, роли, служба'), ('&#x1F4B0;', 'Деньги', 'orange', 'экономика, торговля, бизнес'), ('&#x2696;&#xFE0F;', 'Закон', 'blue', 'правила, суд, государство'), ('&#x1F3FA;', 'История', 'blue', 'эпохи, археология, культура')]),
  ('&#x1F9E0;', 'Знания и мышление', [('&#x1F52C;', 'Наука', 'orange', 'физика, химия, биология, математика'), ('&#x1F4BB;', 'Техника', 'orange', 'машины, изобретения, цифровой мир'), ('&#x1F504;', 'Системы', 'yellow', 'связи, причины, циклы, компромиссы'), ('&#x1F9E9;', 'Мышление', 'yellow', 'логика, доводы, ошибки мышления')]),
]
YOUNG = {'Природа', 'Еда', 'Тело', 'Космос', 'Дом', 'Семья', 'Сказки', 'Спорт', 'Приключения', 'Город', 'Искусство', 'Профессии'}  # themes with a 6+ level

# 4a The taxonomy sheet (for the customer, not a game screen)
CSS += '''
.tax{background:var(--card);border:2px solid var(--line);border-radius:14px;padding:6px 10px 8px;flex:none}
.tax h4{font-size:13px;font-weight:800;letter-spacing:.04em;margin-bottom:4px;display:flex;align-items:center;gap:6px}
.tax h4 .e{font-size:16px}
.tax p{display:grid;grid-template-columns:22px 92px 1fr;gap:6px;align-items:center;font-size:12px;line-height:1.25;padding:2px 0}
.tax p .e{font-size:15px}
.tax p b{font-size:13.5px}
.sdd{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:-1px;border:1px solid rgba(0,0,0,.15)}
.sdline{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px;color:var(--muted);flex:none}
.sum.top{background:var(--card);border:2px solid var(--line);border-radius:14px;padding:8px 12px}
.gr.gh{background:#F3EAD3;min-height:34px;border-top:2px solid var(--line)}
.gr.gh .th{grid-column:1 / -1;font-size:12.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.gr.gh .th .e{font-size:16px}
.dgrid.tall .gr{min-height:31px}
.dgrid.tall .bx{width:24px;height:24px}
.phone:has(.scr.sheet){height:auto}
.scr.sheet{height:auto;overflow:visible}
'''
def tax_sheet():
    out = ''
    for gem, gname, items in GROUPS:
        rows = ''.join(f'<p><i class="e">{e}</i><b>{n}</b><span><i class="sdd" style="background:{SD[c]}"></i>{d}</span></p>' for e, n, c, d in items)
        out += f'<div class="tax"><h4><i class="e">{gem}</i>{gname}</h4>{rows}</div>'
    legend = ''.join(f'<span><i class="sdd" style="background:{SD[k]}"></i>{SD_RU[k]}</span>' for k in SD)
    return out + f'<div class="sdline">{legend}</div>'
S('Темы: 5 групп по смыслу', 'Это лист для вас, не экран игры. 20 тем в пяти группах; точка — «домашний» уровень спиральной динамики темы: бежевый 3, фиолетовый 3, красный 2, синий 3, оранжевый 4, зелёный 2 (+ экология в «Природе»), жёлтый 2, бирюзовый 1. В игре цвета уровней не показываются — зелёный, оранжевый и красный там уже значат фазы хода.',
  top(SP, 'Темы PICKIT') + tax_sheet(), 'sheet')

# 4 Dictionaries: grouped grid, empty cells instead of dashes, honest word count
themes = sk.themes
sel = {('nature', 8), ('nature', 12), ('food', 8), ('people', 12), ('sport', 8), ('science', 12), ('science', 16), ('tech', 12), ('history', 12), ('systems', 12), ('systems', 16), ('mind', 12), ('mind', 16)}
sel2 = {('Природа', 8), ('Космос', 8), ('Космос', 12), ('Чувства', 12), ('Сказки', 8), ('Приключения', 8), ('Наука', 12), ('Системы', 12), ('Системы', 16), ('Мышление', 12), ('Мышление', 16), ('История', 12), ('Деньги', 12)}
rows = ['<div class="gr h"><span class="all">тема</span><span>6+</span><span>8+</span><span>12+</span><span>16+</span></div>']
for gem, gname, items in GROUPS:
    rows.append(f'<div class="gr gh"><span class="th"><i class="e">{gem}</i>{gname}</span></div>')
    for e, n, c, d in items:
        cells = ''.join('<span class="empty"></span>' if (a == 6 and n not in YOUNG) else f'<span class="bx {"on" if (n, a) in sel2 else ""}"></span>' for a in (6, 8, 12, 16))
        rows.append(f'<div class="gr"><span class="th"><i class="e">{e}</i>{n}</span>{cells}</div>')
S('Словари', '20 тем в пяти группах по смыслу; заголовок группы — тоже кнопка: выбирает всю группу. Вместо прочерков — пустые клетки (у тем без уровня 6+). Сколько выбрано словарей и слов — сверху, при прокрутке не уезжает; число то же, что потом в настройках (без повторов). Сетка прокручивается под ним.',
  top(BACK, 'Словари', 'шаг 2 из 3') + '<div class="sum top"><span>Выбрано: <b>13</b> · ≈ <b>3 640</b> слов</span><a>Сбросить</a></div>'
  '<div class="dgrid tall">' + ''.join(rows) + '</div><div class="grow"></div>'
  '<button class="btn ink">ДАЛЕЕ: НАСТРОЙКИ →</button>')

# 5-6 Settings: live ribbon preview and consequences
def settings(extra, consequence):
    chips_extra = ''.join(f'<span class="chip{" on" if v == extra else ""}">{"Нет" if v == 0 else v}</span>' for v in (0, 5, 10, 15, 20)) + '<span class="chip">Своё</span>'
    return (top(BACK, 'Настройки', 'шаг 3 из 3') +
      f'<div class="dsum">{em("BOOKS")}<div><b>13 словарей</b><br>≈ 3 640 слов</div><a>Изменить</a></div>'
      f'<div class="lbl">{em("GLOBE")}Язык слов</div>'
      '<div class="chips c3"><span class="chip">Русский</span><span class="chip">English</span><span class="chip on">Оба</span></div>'
      f'<div class="lbl">{em("HATE")}Слов в шляпе</div>'
      '<div class="chips"><span class="chip">20</span><span class="chip">30</span><span class="chip on">40</span><span class="chip">60</span><span class="chip">100</span><span class="chip">Своё</span></div>'
      f'<div class="lbl"><span class="dot g"></span>{em("SPEAK")}Время на объяснение, с</div>'
      '<div class="chips"><span class="chip">20</span><span class="chip">30</span><span class="chip">45</span><span class="chip on">60</span><span class="chip">90</span><span class="chip">Своё</span></div>'
      f'<div class="lbl"><span class="dot o"></span>{em("BELL")}Доп. время — только ответ, с</div>'
      f'<div class="chips">{chips_extra}</div>'
      + legend(extra) +
      f'<div class="grow"></div><div class="cons">{consequence}</div>'
      '<button class="btn ink">НАЧАТЬ ИГРУ</button>')
S('Настройки', 'Под выбором времени — тот же ход, что будет в игре: зелёное 60 с, 🔔, оранжевое 10 с, 🔔🔔. Над кнопкой — последствия выбора до старта. Отдельная строка «🤐 не говорит · 🙋 ещё отвечает» больше не нужна: это видно в легенде.',
  settings(10, '<span>≈ 10 ходов</span>·<span>≈ 15 мин</span>·<span>каждый объяснит 2–3 раза</span>'))
S('Настройки: без доп. времени', 'Выбрали «Нет» — оранжевая часть исчезла сразу и в легенде, и потом в игре: после 60 с сразу время вышло.',
  settings(0, '<span>≈ 10 ходов</span>·<span>≈ 13 мин</span>·<span>каждый объяснит 2–3 раза</span>'))

# 7 Handoff
S('Передача телефона', 'Тёмный экран — время стоит, слово скрыто. Перед стартом объясняющий видит весь свой ход как схему, а не абзац. Число слов — прямо на ленте шляпы. Отвечающий — одной строкой, правила — одной строкой.',
  top('<span class="ic">≡</span>', 'Ход 5') +
  band('grey', 'PAUSE', 'ВРЕМЯ СТОИТ', '1:00', 0) + legend() +
  f'<div class="spot"><div class="circle">{hatn(31)}</div></div>'
  f'<p class="over">{em("PHONE")}ТЕЛЕФОН БЕРЁТ</p><h2 class="bigname">МАША</h2>'
  f'<p class="answer">{em("HAND")} отвечает <b>ПЕТЯ</b></p>'
  f'<p class="ruleline">{em("NO")} само слово · однокоренные · жесты</p>'
  '<button class="btn gold">Я МАША — СТАРТ</button><a class="linkc mut">Пропустить ход</a>', 'dark')

# 8-11 Turn phases
S('Ход: объясняй', 'Лента показывает весь ход: курсор в зелёной части, впереди 🔔 и короткий оранжевый хвост. Большие цифры — время до ближайшего сигнала.',
  top(PAUSEBTN, 'Ход 5') + band('green', 'SPEAK', 'ОБЪЯСНЯЙ!', '0:39', 21) +
  roles(sk.SPEAKS_OK('МАША'), sk.ANSW_OK('ПЕТЯ')) + card('ВУЛКАН', 6, 'VOLCANO', 7) +
  sk.meta('Угадано: <b>1</b>', 30) + '<div class="actions one"><button class="btn ok">✓ УГАДАНО</button></div>')
S('Ход: последние секунды', 'Отдельного «Скоро сигнал» больше нет — фаза та же, «Объясняй!». Цифры краснеют, тикает, а оранжевый хвост впереди курсора мягко пульсирует: видно, что будет дальше.',
  top(PAUSEBTN, 'Ход 5') + band('green', 'SPEAK', 'ОБЪЯСНЯЙ!', '0:04', 56, 'hurry', pulse=True) +
  roles(sk.SPEAKS_OK('МАША'), sk.ANSW_OK('ПЕТЯ')) + card('ЛАБИРИНТ', 8, 'LABYRINTH', 9) +
  sk.meta('Угадано: <b>2</b>', 29) + '<div class="actions one"><button class="btn ok">✓ УГАДАНО</button></div>')
S('Ход: тихо, только ответ', '🔔 — курсор перешёл в оранжевую часть, зелёная побледнела. Название фазы — «ТИХО! ТОЛЬКО ОТВЕТ», так же, как в правилах. На кнопке написано последствие: угадал — слово засчитано и ход окончен.',
  top(PAUSEBTN, 'Ход 5') + band('orange', 'BELL', 'ТИХО! ТОЛЬКО ОТВЕТ', '0:08', 62) +
  roles(sk.SPEAKS_NO('МАША'), sk.ANSW_OK('ПЕТЯ')) + card('ИЗОБРЕ-<br>ТАТЕЛЬ', 7, 'INVENTOR', 8, True) +
  '<div class="actions one"><button class="btn ok">✓ УГАДАНО<small>и ход окончен</small></button></div>', 't-orange')
S('Ход: время вышло', '🔔🔔 — лента пройдена, горит красная точка. Вопрос обращён к отвечающему по имени, на кнопках — последствия.',
  top(SP, 'Ход 5') + band('red', 'BELL2', 'ВРЕМЯ ВЫШЛО', '0:00', 70, stop_on=True) +
  roles(sk.SPEAKS_NO('МАША'), sk.ANSW_NO('ПЕТЯ')) + card('ИЗОБРЕ-<br>ТАТЕЛЬ', 7, 'INVENTOR', 8, True) +
  '<p class="ask">Петя успел угадать?</p>'
  '<div class="actions yn"><button class="btn no">✕ НЕТ<small>слово в шляпу</small></button><button class="btn ok">✓ ДА<small>засчитать</small></button></div>', 't-red')

# 12 Pause: dark like handoff, one line instead of two paused role cards
S('Пауза', 'Тёмная, как передача телефона: время стоит, слово скрыто. Вместо двух карточек «пауза» — одна строка: к кому и с какого места вернёмся. Если пауза включилась сама — честно сказано почему.',
  top(SP, 'Ход 5') + band('grey', 'PAUSE', 'ПАУЗА', '0:14<small>до 🔔</small>', 46) +
  f'<p class="answer">Вернёмся: {em("SPEAK")} <b>МАША</b> → {em("HAND")} <b>ПЕТЯ</b></p>'
  '<p class="ruleline">Пауза включилась сама: телефон заблокировали</p>'
  f'<div class="wordcard closed">{HATSVG}<p>Слово скрыто</p></div>'
  '<button class="btn gold">ПРОДОЛЖИТЬ ХОД</button>'
  '<div class="pair"><button class="btn sm ghost">Закончить ход</button><button class="btn sm ghost">Завершить игру</button></div>', 'dark')

# 13 Turn summary with the round
S('Итог хода', 'Строка «Дальше:» превратилась в круг: видно, кто уже объяснял в этом круге (✓), кто берёт телефон (📱🗣️) и кто отвечает (🙋). Каждый за столом видит, когда его очередь. Очков на чипах нет — общего рейтинга здесь по-прежнему нет.',
  top(SP, 'Итог хода 5') + f'<div class="band ink"><div class="band-row"><div class="band-t">{em("DONE")}<span>ХОД ОКОНЧЕН</span></div></div></div>' +
  roles(f'<div class="role pts">{em("SPEAK")}<div><div class="nm">МАША</div><div class="st">+3</div></div></div>',
        f'<div class="role pts">{em("HAND")}<div><div class="nm">ПЕТЯ</div><div class="st">+3</div></div></div>') +
  '<div class="list">'
  '<div class="row"><span>СЕКРЕТ<small>SECRET</small></span><span class="pill ok">✓ угадано</span></div>'
  '<div class="row"><span>ВУЛКАН<small>VOLCANO</small></span><span class="pill ok">✓ угадано</span></div>'
  '<div class="row"><span>ЛАБИРИНТ<small>LABYRINTH</small></span><span class="pill ok">✓ угадано</span></div>'
  '<div class="row"><span>ИЗОБРЕТАТЕЛЬ<small>INVENTOR</small></span><span class="pill back">↩ в шляпу</span></div>'
  '</div><p class="fnote">Ошиблись? Нажмите на слово.</p>'
  '<div class="round"><h4>СЛЕДУЮЩИЙ ХОД</h4>'
  + roles(role('wait nx', 'SPEAK', 'ПЕТЯ', 'объясняет'), role('wait na', 'HAND', 'ОЛЯ', 'отвечает')) +
  '<div class="track"><span class="tk done">✓ Маша</span><b>→</b><span class="tk next">&#x1F4F1; Петя</span><b>→</b><span class="tk">Оля</span><b>→</b><span class="tk">Папа</span><b>↩</b></div>'
  '<p class="trk">круг 2 · объяснили 1 из 4 · в шляпе 28</p></div>'
  '<div class="grow"></div><button class="btn ink">ПЕРЕДАТЬ ТЕЛЕФОН → ПЕТЯ</button>')

# 14 Results: turns under names, a fairness note
medals = ['&#x1F947;', '&#x1F948;', '&#x1F949;', '&#x1F338;']
rows = [('Маша', 13, 10, 23, 4), ('Петя', 10, 12, 22, 4), ('Оля', 9, 10, 19, 3), ('Папа', 8, 8, 16, 3)]
tr = ''.join(f'<div class="tr"><i class="md">{medals[i]}</i><b>{n}<span class="turns">{t} хода</span></b>'
             f'<span>{"<span class=mx>13</span>" if ex == 13 else ex}</span><span>{"<span class=mx>12</span>" if gu == 12 else gu}</span><strong>{tot}</strong></div>'
             for i, (n, ex, gu, tot, t) in enumerate(rows))
S('Результаты', 'Под каждым именем — сколько ходов он объяснял. Если ходов было не поровну, это сказано прямо: разница в очках — от числа ходов, а не оттого, что кто-то «хуже». Медали и конфетти остаются.',
  sk.confetti() + top(SP, 'Игра окончена', '40 слов · 14 ходов') +
  f'<div class="grow col win">{HATSVG}<p class="over">{em("TROPHY")}ПЕРВОЕ МЕСТО</p><h2>МАША</h2></div>'
  f'<div class="table"><div class="tr h"><i></i><b style="font-size:12px;font-weight:700">игрок</b><span>{em("SPEAK")}</span><span>{em("HAND")}</span><span style="font-size:12px">всего</span></div>{tr}</div>'
  '<p class="fair">Оля и Папа объясняли на 1 раз меньше</p>'
  '<button class="btn ink">ПОВТОРИТЬ<small>те же игроки, словари и настройки</small></button><button class="btn ghost">НОВАЯ ИГРА</button>', 'party')

# 15 How to play: the same ribbon as a loop
S('Как играть', 'Правила выглядят так же, как игра: те же цвета, названия фаз, пары значков и длительности из ваших настроек. Цикл замкнут: после итога телефон идёт соседу, и всё сначала.',
  top(BACK, 'Как играть') +
  f'<div class="step w">{em("PHONE")}<div><b>Возьми телефон · время стоит</b>Нажми «Старт». Слово видишь только ты.</div></div>'
  f'<div class="step g">{em("SPEAK")}<div><b>Объясняй! · 60 с</b>🗣️ говорит, 🙋 отвечает. Угадал — «Угадано», новое слово.</div></div>'
  f'<p class="conn">{em("BELL")} сигнал</p>'
  f'<div class="step o">{em("ZIP")}<div><b>Тихо! Только ответ · 10 с</b>🤐 молчит, 🙋 ещё может ответить.</div></div>'
  f'<p class="conn">{em("BELL2")} двойной сигнал</p>'
  f'<div class="step r">{em("BELL2", "e b2")}<div><b>Время вышло</b>🤐🤐 все молчат. Отметь: успели угадать или нет.</div></div>'
  f'<div class="step k">{em("DONE")}<div><b>Итог хода</b>Проверь слова → телефон соседу.</div></div>'
  f'<p class="loop">{em("LOOP")} и так по кругу, пока шляпа не опустеет</p>'
  f'<div class="rules light"><p>{em("NO")}<span>Нельзя: само слово, однокоренные, жесты</span></p><p>{em("HATE")}<span>Не угадали — слово остаётся в шляпе</span></p></div>'
  '<div class="grow"></div><button class="btn ink">ПОНЯТНО</button>')

frames = []
for i, (title, desc, body, cls) in enumerate(screens, 1):
    frames.append(f'''<div class="frame">
  <div class="ttl"><span class="n">{i}</span><b>{title}</b><a href="#y{i}">на весь экран</a></div>
  <section class="phone" id="y{i}"><div class="scr {cls}">{body}</div></section>
  <p class="desc">{desc}</p>
</div>''')

HEAD = f'''<header class="head">
  <h1><svg><use href="#hat"/></svg>PICKIT — «жёлтый» интерфейс (предложение)</h1>
  <p>{len(screens)} экранов. Принципы: цвет — это фаза, значок — кто может говорить; весь ход — одна лента; последствие написано на кнопке, которая его вызывает; экран не обещает того, чего не будет; никаких всплывающих подсказок — интерфейс объясняет себя устройством. Текущая раскадровка: <a href="sketches.html">sketches.html</a>.</p>
</header>'''

html = f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="only light">
<title>PICKIT — «жёлтый» интерфейс</title>
<style>{CSS}</style>
</head>
<body>
{sk.SVGDEFS}
{HEAD}
<main class="board">
{chr(10).join(frames)}
</main>
</body>
</html>
'''
open(OUT, 'w', encoding='utf-8').write(html)
print('yellow screens:', len(screens), 'bytes:', len(html.encode()))
