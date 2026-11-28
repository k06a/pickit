# Builds the screen storyboard design/sketches.html.  Run: python3 design/build_sketches.py
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'sketches.html')
themes = json.load(open(os.path.join(HERE, '..', 'dicts', 'themes.json'), encoding='utf-8'))['themes']

E = {
 'SPEAK': '&#x1F5E3;&#xFE0F;', 'ZIP': '&#x1F910;', 'HAND': '&#x1F64B;', 'BELL': '&#x1F514;',
 'ALARM': '&#x23F0;', 'PAUSE': '&#x23F8;&#xFE0F;', 'HOURGLASS': '&#x23F3;', 'PHONE': '&#x1F4F1;',
 'NO': '&#x1F6AB;', 'SHH': '&#x1F92B;', 'DONE': '&#x2705;', 'TROPHY': '&#x1F3C6;', 'GLOBE': '&#x1F30D;',
 'TIMER': '&#x23F1;&#xFE0F;', 'BOOKS': '&#x1F4DA;', 'GO': '&#x1F7E2;', 'ORANGE': '&#x1F7E0;', 'RED': '&#x1F534;',
 'HATE': '&#x1F3A9;', 'TRASH': '&#x1F5D1;&#xFE0F;', 'PEOPLE': '&#x1F465;', 'BULB': '&#x1F4A1;',
}
def em(k, cls='e'): return f'<i class="{cls}">{E[k]}</i>'

CSS = r'''
:root{
  --bg:#F6EEDC; --card:#FFFDF7; --ink:#14121A; --gold:#F5B82E; --gold-d:#B98512;
  --green:#187A41; --green-d:#0E5229; --red:#C7362F; --orange:#B8540A;
  --muted:#6B6257; --line:#DCCFAF; --green-bg:#DDF0E3; --red-bg:#F8DEDB; --wait-bg:#EFE7D4;
}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;background:#E7E0D0;color:var(--ink);line-height:1.3}
button{font:inherit;color:inherit;border:0;background:none}
a{color:inherit}
.e{font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;font-style:normal;line-height:1;display:inline-block}

/* ---------- board ---------- */
.head{max-width:1280px;margin:0 auto;padding:28px 20px 4px}
.head h1{font-size:30px;font-weight:800;display:flex;align-items:center;gap:12px}
.head h1 svg{width:56px;height:42px;flex:none}
.head>p{margin-top:8px;font-size:16px;color:#3D372F;max-width:900px}
.legend{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.legend span{background:var(--card);border:2px solid var(--line);border-radius:999px;padding:6px 14px 6px 8px;font-size:15px;font-weight:700;display:flex;align-items:center;gap:8px}
.legend .e{font-size:24px}
.flow{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;align-items:stretch}
.flow .ph{border-radius:14px;padding:10px 14px;font-size:15px;line-height:1.45;flex:1 1 160px;border:2px solid transparent}
.flow .ph b{display:block;font-size:15px;margin-bottom:2px}
.flow .ph .e{font-size:20px;vertical-align:-3px}
.flow .ph.w{background:var(--wait-bg);border-color:#CDBF9F}
.flow .ph.g{background:var(--green-bg);border-color:var(--green)}
.flow .ph.o{background:#FBE7CF;border-color:var(--orange)}
.flow .ph.r{background:var(--red-bg);border-color:var(--red)}
.flow .sig{align-self:center;font-weight:800;font-size:13px;text-align:center;line-height:1.3;flex:0 0 auto}
.flow .sig .e{font-size:22px}
.board{display:grid;grid-template-columns:repeat(auto-fill,minmax(390px,1fr));gap:44px 20px;max-width:1280px;margin:0 auto;padding:28px 20px 70px}
.frame{display:flex;flex-direction:column;align-items:center;gap:12px}
.ttl{width:380px;max-width:100%;display:flex;align-items:center;gap:10px}
.ttl .n{width:34px;height:34px;border-radius:50%;background:var(--ink);color:var(--bg);font-weight:800;display:flex;align-items:center;justify-content:center;flex:none}
.ttl b{font-size:18px;font-weight:800;flex:1}
.ttl a{font-size:13px;color:#7A5A00;white-space:nowrap}
.desc{width:380px;max-width:100%;font-size:14px;color:#453F35;line-height:1.4}
.phone{box-sizing:content-box;width:360px;height:740px;border:10px solid var(--ink);border-radius:42px;overflow:hidden;background:var(--bg);box-shadow:0 14px 34px rgba(20,18,26,.22);flex:none}
.phone:target{position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;border:0;border-radius:0;z-index:50;box-shadow:none}
@media (max-width:430px){
  .board{grid-template-columns:1fr;padding:20px 10px 50px}
  .phone{width:calc(100vw - 40px);border-width:8px;border-radius:34px}
}

/* ---------- screen ---------- */
.scr{height:100%;display:flex;flex-direction:column;gap:10px;padding:14px 16px 18px;background:var(--bg);overflow:hidden}
.scr.dark{background:var(--ink);color:var(--bg)}
.scr.t-orange{background:#FBE7CF}
.scr.t-red{background:#F6DAD6}
.grow{flex:1;min-height:0}
.col{display:flex;flex-direction:column;align-items:center;justify-content:center}
.top{display:grid;grid-template-columns:40px 1fr 40px;align-items:center;gap:8px;min-height:44px;flex:none}
.tt{text-align:center;line-height:1.15;min-width:0}
.tt b{display:block;font-size:17px;font-weight:800}
.tt small{font-size:12.5px;color:var(--muted)}
.dark .tt small{color:#C4BAA6}
.sp{width:40px;height:40px}
.top.wide{grid-template-columns:auto 1fr 40px}
.seg{display:flex;border:2px solid var(--ink);border-radius:999px;overflow:hidden;height:40px;font-weight:800;font-size:14px;letter-spacing:.04em}
.seg span{display:flex;align-items:center;justify-content:center;width:46px}
.seg span.on{background:var(--ink);color:var(--bg)}
.ic{width:40px;height:40px;border-radius:50%;border:2px solid currentColor;display:flex;align-items:center;justify-content:center;gap:4px;font-weight:800;font-size:18px;flex:none}
.ic i{display:block;width:4px;height:14px;background:currentColor;border-radius:1px}
.ic svg{width:20px;height:20px}
.mut{color:var(--muted)}
.dark .mut{color:#C4BAA6}

.btn{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;min-height:62px;border-radius:20px;font-size:18px;font-weight:800;letter-spacing:.02em;text-align:center;padding:8px 14px;flex:none}
.btn.ink{background:var(--ink);color:var(--bg);box-shadow:0 5px 0 rgba(20,18,26,.3)}
.btn.gold{background:var(--gold);color:var(--ink);box-shadow:0 5px 0 var(--gold-d)}
.btn.ghost{background:var(--card);border:2.5px solid var(--ink)}
.btn.sm{min-height:48px;font-size:14.5px;letter-spacing:0;border-radius:16px;padding:8px 6px}
.btn small{font-size:12.5px;font-weight:600;color:var(--muted);letter-spacing:0;margin-top:2px}
.btn.ink small{color:#C4BAA6}
.btn.ok{background:var(--green);color:#fff;min-height:88px;font-size:25px;border-radius:24px;box-shadow:0 6px 0 var(--green-d)}
.btn.no{background:var(--card);border:2.5px solid var(--ink);min-height:88px;border-radius:24px;font-size:23px;box-shadow:0 6px 0 rgba(20,18,26,.3)}
.btn.ok small{color:#fff;opacity:.92}
.btn.no small{color:var(--muted)}
.btn.ok small,.btn.no small{font-size:13px;font-weight:700}
.btn.skip{background:var(--card);border:2.5px solid var(--ink);min-height:88px;border-radius:24px;font-size:13px;gap:3px;box-shadow:0 6px 0 rgba(20,18,26,.3);padding:6px}
.btn.skip svg{width:50px;height:38px;transform:rotate(180deg)}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:none}
.actions{display:grid;grid-template-columns:100px 1fr;gap:12px;flex:none;padding-bottom:6px}
.actions.one{grid-template-columns:1fr}
.actions.yn{grid-template-columns:1fr 1fr}
.linkc{text-align:center;font-size:14px;font-weight:700;flex:none;text-decoration:underline;text-underline-offset:3px}
.ask{text-align:center;font-size:17px;font-weight:800;flex:none}

/* ---------- phase bar ---------- */
.band{border-radius:18px;padding:10px 14px 12px;color:#fff;flex:none}
.band-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.band-t{display:flex;align-items:center;gap:9px;font-size:19px;font-weight:800;letter-spacing:.02em;line-height:1.1;min-width:0}
.band-t .e{font-size:28px;flex:none}
.clock{font-size:42px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1;flex:none}
.bar{height:8px;border-radius:4px;background:rgba(255,255,255,.32);margin-top:9px;overflow:hidden}
.bar i{display:block;height:100%;background:#fff;border-radius:4px}
.band.green{background:var(--green)}
.band.orange{background:var(--orange)}
.band.red{background:var(--red)}
.band.grey{background:#DDD3BC;color:var(--ink)}
.band.grey .bar{background:rgba(20,18,26,.16)} .band.grey .bar i{background:var(--ink)}
.band.ink{background:var(--ink);color:var(--bg)}
.band.hurry .clock{background:#fff;color:var(--red);border-radius:14px;padding:4px 10px;margin:-4px 0}

/* ---------- roles: who talks, who answers ---------- */
.roles{display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:none}
.role{display:flex;align-items:center;gap:8px;border-radius:16px;border:2px solid;padding:7px 10px;min-height:62px;color:var(--ink);min-width:0}
.role>.e{font-size:32px;flex:none}
.role div{min-width:0}
.role .nm{font-size:17px;font-weight:800;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.role .st{font-size:14.5px;font-weight:800;line-height:1.15;margin-top:2px;white-space:nowrap}
.role.ok{background:var(--green-bg);border-color:var(--green)} .role.ok .st{color:var(--green)}
.role.no{background:var(--red-bg);border-color:var(--red)} .role.no .st{color:var(--red)}
.role.wait{background:var(--wait-bg);border-color:#CDBF9F} .role.wait .st{color:#5E5546}
.role.pts{background:#FCEBC0;border-color:var(--gold-d)} .role.pts .st{color:var(--ink)}
.role.pts .st{font-size:26px;font-weight:900;line-height:1}

/* ---------- word card ---------- */
.wordcard{flex:1;min-height:0;background:var(--card);border:3px solid var(--ink);border-radius:28px;box-shadow:0 6px 0 var(--ink);display:flex;flex-direction:column;overflow:hidden;margin-bottom:6px}
.lang{flex:1;min-height:0;container-type:size;display:flex;align-items:center;justify-content:center;position:relative}
.lang+.lang{border-top:2px dashed var(--line)}
.lang.l2{flex:1.7}
.lg{position:absolute;left:12px;top:9px;font-size:11px;font-weight:800;letter-spacing:.08em;color:var(--muted);border:1.5px solid var(--line);border-radius:7px;padding:1px 6px;background:var(--bg)}
.word{font-weight:800;line-height:1.1;text-align:center;letter-spacing:.01em;font-size:min(calc((100cqw - 36px)/(var(--n)*.74)),calc((100cqh - 46px)/(var(--l,1)*1.2)),104px)}
.wordcard.closed{align-items:center;justify-content:center}
.wordcard.closed svg{width:120px;height:90px}
.wordcard.closed p{font-weight:800;font-size:20px;margin-top:10px}
.meta{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px;color:var(--muted);flex:none}
.meta b{color:var(--ink)}
.meta svg{width:24px;height:18px;vertical-align:-3px}

/* ---------- start ---------- */
.hat-xl{width:180px;height:135px}
.logo{font-size:54px;font-weight:900;letter-spacing:.1em;margin:10px 0 0 .1em;line-height:1}
.tag{font-size:17px;color:var(--muted);margin-top:10px;text-align:center}

/* ---------- players ---------- */
.note{background:#EDE3C9;border-radius:14px;padding:10px 12px;font-size:14px;line-height:1.35;flex:none}
.note .e{font-size:18px;vertical-align:-3px}
.plist{display:flex;flex-direction:column;gap:8px;flex:none}
.prow{display:grid;grid-template-columns:30px 1fr 44px;gap:8px;align-items:center}
.prow>i{font-style:normal;font-weight:800;color:var(--muted);text-align:center;font-size:16px}
.inp{height:52px;border-radius:14px;border:2px solid var(--line);background:var(--card);display:flex;align-items:center;padding:0 14px;font-size:18px;font-weight:700}
.prow em{font-style:normal;width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:18px;font-weight:700}
.inp.ph{color:#B4A685;font-weight:600}
.tags{display:flex;flex-wrap:wrap;gap:8px;flex:none}
.ntag{display:inline-flex;align-items:center;height:40px;border-radius:20px;border:2px solid var(--line);background:var(--card);font-size:15px;font-weight:700;position:relative}
.ntag .tx{padding:0 6px 0 14px;white-space:nowrap}
.ntag .xx{width:34px;height:100%;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:13px;border-left:1.5px solid var(--line);border-radius:0 20px 20px 0}
.ntag.on{background:var(--gold);border-color:var(--ink)}
.ntag.on .tx::before{content:"✓ "}
.ntag.on .xx{border-color:rgba(20,18,26,.25);color:var(--ink)}
.tap{box-shadow:0 0 0 5px rgba(24,122,65,.35)}
.tap::after{content:"\1F446";font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;position:absolute;right:-6px;bottom:-26px;font-size:26px;line-height:1;z-index:2}
.xx.tap{box-shadow:0 0 0 4px rgba(199,54,47,.45);background:var(--red-bg);color:var(--red);position:relative}
.xx.tap::after{right:-10px;bottom:-28px}
.gone{opacity:.45;text-decoration:line-through}
.swipe{position:relative;flex:none}
.swipe-bg{position:absolute;inset:0 0 5px 0;border-radius:20px;background:var(--red);color:#fff;display:flex;align-items:center;justify-content:flex-end;padding-right:20px;font-weight:800;font-size:16px;gap:8px}
.swipe-bg .e{font-size:22px}
.swipe>.btn{position:relative;z-index:1}
.swipe>.btn:has(+.del){padding-left:52px;padding-right:52px}
.swipe.moved>.btn{transform:translateX(-150px)}
.swipe.moved::after{content:"\1F448";font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;position:absolute;left:120px;top:50%;font-size:30px;z-index:3;transform:translateY(-30%)}
.swipe .del{position:absolute;right:10px;top:calc(50% - 2px);transform:translateY(-50%);width:34px;height:34px;border-radius:50%;border:2px solid currentColor;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;z-index:2;opacity:.7}
.swipe .btn.ink+.del{color:var(--bg)}
.swipe.hover .del{opacity:1;background:var(--red);border-color:var(--red);color:#fff}
.toast{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--ink);color:var(--bg);border-radius:16px;padding:10px 10px 10px 16px;font-size:14.5px;font-weight:600;flex:none}
.toast b{background:var(--gold);color:var(--ink);border-radius:12px;padding:8px 14px;font-size:14px;font-weight:800}
.fnote{font-size:14px;color:var(--muted);text-align:center;flex:none}

/* ---------- dictionaries: theme × age grid ---------- */
.dgrid{background:var(--card);border:2px solid var(--line);border-radius:18px;overflow:hidden;flex:none}
.gr{display:grid;grid-template-columns:1fr repeat(4,42px);align-items:center;gap:2px;padding:0 8px 0 10px;min-height:33px;border-top:1px solid var(--line)}
.gr.h{border-top:0;background:#EDE3C9;min-height:32px;font-size:14px;font-weight:800;text-align:center}
.gr.h span{text-decoration:underline;text-decoration-color:#B4A685;text-underline-offset:3px}
.gr.h .all{text-align:left;font-size:12.5px;font-weight:700;color:var(--muted);text-decoration:none}
.th{display:flex;align-items:center;gap:7px;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden}
.th .e{font-size:19px}
.gr.star{background:#FFF6DC}
.bx{width:26px;height:26px;border-radius:8px;border:2px solid #CDBF9F;background:#fff;margin:0 auto;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:15px}
.bx.on{background:var(--gold);border-color:var(--ink)} .bx.on::after{content:"✓"}
.bx.na{border:0;background:none;color:#CDBF9F} .bx.na::after{content:"—"}
.sum{display:flex;justify-content:space-between;align-items:center;font-size:14px;flex:none;padding:0 4px}
.sum b{font-size:16px}
.sum a{font-weight:700;text-decoration:underline;text-underline-offset:3px;color:var(--muted)}

/* ---------- settings ---------- */
.lbl{font-size:13px;font-weight:800;letter-spacing:.06em;color:var(--muted);text-transform:uppercase;flex:none;margin-top:2px;display:flex;align-items:center;gap:7px}
.lbl .e{font-size:18px}
.chips{display:grid;grid-template-columns:repeat(5,1fr) 1.35fr;gap:6px;flex:none}
.chips.c3{grid-template-columns:repeat(3,1fr)}
.chip{height:44px;min-width:0;padding:0 4px;border-radius:22px;border:2px solid var(--line);background:var(--card);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700}
.chip.on{background:var(--gold);border:2.5px solid var(--ink);font-weight:800}
.hint{font-size:13.5px;color:var(--muted);flex:none;display:flex;align-items:center;gap:6px}
.hint .e{font-size:18px}
.dsum{display:flex;align-items:center;gap:10px;background:var(--card);border:2px solid var(--line);border-radius:16px;padding:8px 12px;flex:none}
.dsum>.e{font-size:26px}
.dsum div{flex:1;font-size:14px;line-height:1.3}
.dsum b{font-size:15px}
.dsum a{font-size:14px;font-weight:700;text-decoration:underline;text-underline-offset:3px}

/* ---------- phone handoff ---------- */
.spot{flex:1;min-height:70px;display:flex;align-items:center;justify-content:center}
.circle{height:min(100%,150px);aspect-ratio:1;border-radius:50%;background:var(--bg);display:flex;align-items:center;justify-content:center}
.circle svg{width:72%;height:56%}
.over{font-size:13px;font-weight:800;letter-spacing:.16em;color:var(--gold);text-align:center;flex:none}
.over .e{font-size:16px;vertical-align:-2px;margin-right:4px}
.bigname{font-size:46px;font-weight:900;text-align:center;line-height:1;letter-spacing:.03em;flex:none}
.rules{border:1.5px solid #4B4654;border-radius:14px;padding:8px 12px;font-size:14.5px;line-height:1.3;flex:none;display:flex;flex-direction:column;gap:5px}
.rules p{display:flex;align-items:center;gap:10px}
.rules .e{font-size:20px;flex:none;width:24px;text-align:center}

/* ---------- turn summary ---------- */
.list{background:var(--card);border:2px solid var(--line);border-radius:18px;overflow:hidden;flex:none}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 10px 0 14px;min-height:46px;border-top:1px solid var(--line);font-weight:800;font-size:15px}
.row:first-child{border-top:0}
.row>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pill{flex:none}
.row small{font-size:11.5px;font-weight:700;color:var(--muted);margin-left:6px;letter-spacing:.02em}
.pill{font-size:13px;font-weight:800;padding:6px 12px;border-radius:999px;white-space:nowrap}
.pill.ok{background:var(--green);color:#fff}
.pill.back{background:var(--wait-bg);border:2px solid var(--ink);padding:4px 10px}
.next{text-align:center;font-size:15px;flex:none;display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap}
.next .e{font-size:20px}

/* ---------- results ---------- */
.win{text-align:center;flex:none}
.win svg{width:104px;height:78px}
.win .over{color:var(--gold-d)}
.win h2{font-size:44px;font-weight:900;line-height:1;letter-spacing:.03em;margin-top:2px}
.table{background:var(--card);border:2px solid var(--line);border-radius:18px;overflow:hidden;flex:none}
.tr{display:grid;grid-template-columns:28px 1fr 56px 56px 50px;gap:6px;align-items:center;padding:7px 12px;border-top:1px solid var(--line);min-height:50px;text-align:center}
.tr.h{min-height:0;padding:6px 12px;border-top:0;background:#EDE3C9;font-size:12px;font-weight:700;color:var(--muted)}
.tr.h .e{font-size:24px}
.tr>i{font-style:normal;font-weight:800;font-size:16px;color:var(--muted)}
.tr b{font-size:17px;font-weight:800;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tr span{font-size:19px;font-weight:800}
.tr .mx{display:inline-flex;align-items:center;justify-content:center;min-width:36px;height:34px;border-radius:17px;background:var(--gold);padding:0 6px}
.tr strong{font-size:24px;font-weight:900}
.tr .md{font-size:24px;line-height:1}
.scr.party{position:relative}
.confetti{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:3}
.confetti i{position:absolute;display:block;border-radius:2px}
.tnote{font-size:13px;color:var(--muted);text-align:center;flex:none}
.tnote .e{font-size:16px;vertical-align:-2px}

/* ---------- how to play ---------- */
.steps{display:flex;flex-direction:column;gap:7px;flex:none}
.step{border-radius:14px;padding:8px 12px;font-size:14px;line-height:1.35;border-left:8px solid;display:grid;grid-template-columns:34px 1fr;gap:8px;align-items:center}
.step>.e{font-size:28px}
.step b{display:block;font-size:15px}
.step.w{background:var(--wait-bg);border-color:#8A7F6C}
.step.g{background:var(--green-bg);border-color:var(--green)}
.step.o{background:#FBE7CF;border-color:var(--orange)}
.step.r{background:var(--red-bg);border-color:var(--red)}
.step .inl{font-size:17px;vertical-align:-3px}

/* ---------- small phones ---------- */
@media (max-width:340px){
  .scr{padding:10px 12px 14px;gap:8px}
  .band{padding:8px 12px 10px}
  .band-t{font-size:16px} .band-t .e{font-size:24px}
  .clock{font-size:36px}
  .role{padding:6px 8px;gap:6px} .role>.e{font-size:28px}
  .role .nm{font-size:15px} .role .st{font-size:12.5px}
  .btn{font-size:16px}
  .btn.ok{font-size:21px;min-height:80px}
  .btn.no{font-size:20px;min-height:80px}
  .btn.skip{min-height:80px}
  .actions{grid-template-columns:88px 1fr;gap:10px}
  .meta{font-size:12.5px}
  .chip{font-size:15px}
  .rules{font-size:13px}
  .bigname{font-size:38px}
  .gr{grid-template-columns:1fr repeat(4,36px);min-height:30px}
  .th{font-size:14px}
}
@media (max-height:600px){
  .scr{overflow-y:auto}
  .spot{flex:none;height:70px;min-height:0}
}
'''

SND = '<span class="ic"><svg><use href="#snd"/></svg></span>'
PAUSEBTN = '<span class="ic"><i></i><i></i></span>'
BACK = '<span class="ic">←</span>'
SP = '<span class="sp"></span>'
def top(left, title, sub=None):
    t = f'<div class="tt"><b>{title}</b>' + (f'<small>{sub}</small>' if sub else '') + '</div>'
    return f'<div class="top">{left}{t}{SND}</div>'
def band(color, emo, title, clock, bar=None, extra=''):
    b = f'<div class="bar"><i style="width:{bar}%"></i></div>' if bar is not None else ''
    return f'<div class="band {color}{extra}"><div class="band-row"><div class="band-t">{em(emo)}<span>{title}</span></div><div class="clock">{clock}</div></div>{b}</div>'
def role(kind, emo, name, status):
    return f'<div class="role {kind}">{em(emo)}<div><div class="nm">{name}</div><div class="st">{status}</div></div></div>'
def roles(a, b): return f'<div class="roles">{a}{b}</div>'
def card(ru, ru_n, en, en_n, two_lines=False):
    l2 = ' l2' if two_lines else ''
    ru_style = f'--n:{ru_n};--l:2' if two_lines else f'--n:{ru_n}'
    return (f'<div class="wordcard"><div class="lang{l2}"><span class="lg">RU</span><div class="word" style="{ru_style}">{ru}</div></div>'
            f'<div class="lang"><span class="lg">EN</span><div class="word" style="--n:{en_n}">{en}</div></div></div>')
HATSVG = '<svg><use href="#hat"/></svg>'
def meta(left, hat):
    return f'<div class="meta"><span>{left}</span><span>{HATSVG} в шляпе: <b>{hat}</b></span></div>'
SKIP_OK = '<div class="actions one"><button class="btn ok">✓ УГАДАНО</button></div>'

SPEAKS_OK = lambda n: role('ok', 'SPEAK', n, 'говорит')
SPEAKS_NO = lambda n: role('no', 'ZIP', n, 'не говорит')
ANSW_OK = lambda n: role('ok', 'HAND', n, 'отвечает')
ANSW_NO = lambda n: role('no', 'ZIP', n, 'не отвечает')

def confetti(n=46, seed=7):
    """Static confetti pieces for the storyboard (the game animates them)."""
    colors = ['#F5B82E', '#C7362F', '#187A41', '#3B6FD8', '#E86FB0', '#7A4FD0']
    x = seed
    def rnd():
        nonlocal x
        x = (x * 1103515245 + 12345) & 0x7fffffff
        return x / 0x7fffffff
    out = []
    for i in range(n):
        w, h = 6 + rnd() * 6, 10 + rnd() * 10
        out.append(f'<i style="left:{rnd()*100:.1f}%;top:{rnd()*100:.1f}%;width:{w:.0f}px;height:{h:.0f}px;'
                   f'background:{colors[i % len(colors)]};transform:rotate({rnd()*360:.0f}deg);opacity:.85"></i>')
    return '<div class="confetti">' + ''.join(out) + '</div>'

screens = []
def S(title, desc, body, cls=''):
    screens.append((title, desc, body, cls))

# 1 Start
def start_top(lang):
    ru, en = ('on', '') if lang == 'ru' else ('', 'on')
    return f'<div class="top wide"><span class="seg"><span class="{ru}">RU</span><span class="{en}">EN</span></span><span></span>{SND}</div>'
S('Старт', '«Повторить» открывает настройку уже заполненной: прошлые игроки выбраны, словари и время те же — можно поправить и начать. «Новая игра» — чистая настройка, имена берутся из памяти тегами. «Продолжить» есть, только если партию не доиграли. Слева вверху — язык интерфейса: RU / EN.',
  start_top('ru') +
  '<div class="grow col"><svg class="hat-xl"><use href="#hat"/></svg><h2 class="logo">ШЛЯПА</h2><p class="tag">Объясни слово — успей до сигнала</p></div>'
  '<button class="btn ink">ПРОДОЛЖИТЬ<small>ход 6 · в шляпе: 28</small></button>'
  '<button class="btn ghost">ПОВТОРИТЬ<small>Маша, Петя, Оля, Папа · 13 словарей · 40 слов</small></button>'
  '<button class="btn ghost">НОВАЯ ИГРА</button>'
  '<a class="linkc">Как играть</a>')

# 1b Start (EN)
S('Старт: английский интерфейс', 'Тот же экран после переключения на EN: весь интерфейс игры на английском. Язык слов на карточках выбирается отдельно в настройках. Здесь нет недоигранной партии, поэтому первая кнопка — «Повторить».',
  start_top('en') +
  '<div class="grow col"><svg class="hat-xl"><use href="#hat"/></svg><h2 class="logo">THE HAT</h2><p class="tag">Explain the word before the signal</p></div>'
  '<button class="btn ink">PLAY AGAIN<small>Anna, Ben, Chloe, Dad · 13 decks · 40 words</small></button>'
  '<button class="btn ghost">NEW GAME</button>'
  '<a class="linkc">How to play</a>')

# 1c-1e Start: deleting saves (swipe on touch screens, ✕ with a mouse, undo toast)
def start_body(buttons, extra=''):
    return (start_top('ru') +
      '<div class="grow col"><svg class="hat-xl"><use href="#hat"/></svg><h2 class="logo">ШЛЯПА</h2><p class="tag">Объясни слово — успей до сигнала</p></div>'
      + buttons + extra + '<a class="linkc">Как играть</a>')
DEL_BG = f'<div class="swipe-bg">{em("TRASH")}УДАЛИТЬ</div>'
CONT = '<button class="btn ink">ПРОДОЛЖИТЬ<small>ход 6 · в шляпе: 28</small></button>'
REP_INK = '<button class="btn ink">ПОВТОРИТЬ<small>Маша, Петя, Оля, Папа · 13 словарей · 40 слов</small></button>'
REP_GHOST = '<button class="btn ghost">ПОВТОРИТЬ<small>Маша, Петя, Оля, Папа · 13 словарей · 40 слов</small></button>'
NEW_GHOST = '<button class="btn ghost">НОВАЯ ИГРА</button>'
S('Старт: смахнуть, чтобы удалить', 'На телефоне сохранение удаляется свайпом влево: под кнопкой открывается красное «Удалить». Протянули дальше трети ширины или смахнули быстро — удалено; не дотянули — кнопка возвращается. «Продолжить» удаляет незаконченную партию, «Повторить» — прошлые настройки. Знакомые имена не трогаются. При первом показе кнопка сама чуть отъезжает — подсказка, что её можно смахнуть.',
  start_body(f'<div class="swipe moved">{DEL_BG}{CONT}</div><div class="swipe">{DEL_BG}{REP_GHOST}</div>' + NEW_GHOST))
S('Старт: удалено, можно вернуть', 'Вместо вопроса «Вы уверены?» — несколько секунд можно вернуть удалённое. Кнопка «Продолжить» исчезла, первой стала «Повторить».',
  start_body(f'<div class="swipe">{DEL_BG}{REP_INK}</div>' + NEW_GHOST, '<div class="toast">Незаконченная игра удалена<b>ВЕРНУТЬ</b></div>'))
S('Старт: с мышкой', 'На компьютере свайпа нет, поэтому на удаляемых кнопках справа есть ✕ (при наведении он становится красным). Тянуть мышкой тоже можно.',
  start_body(f'<div class="swipe">{CONT}<span class="del">✕</span></div><div class="swipe hover">{REP_GHOST}<span class="del">✕</span></div>' + NEW_GHOST))

# 2 Players: remembered names as tags
MEMORY = ['Маша', 'Петя', 'Оля', 'Папа', 'Бабушка', 'Дядя Ваня', 'Лиза', 'Тимур']
def players_screen(rows, on, tap=None, tapx=None, gone=None):
    def row(i, n):
        cls = 'inp' if n else 'inp ph'
        return f'<div class="prow"><i>{i}</i><span class="{cls}">{n or f"Игрок {i}"}</span><em>✕</em></div>'
    def tag(n):
        cls = 'ntag' + (' on' if n in on else '') + (' tap' if n == tap else '') + (' gone' if n == gone else '')
        xx = 'xx tap' if n == tapx else 'xx'
        return f'<span class="{cls}"><span class="tx">{n}</span><span class="{xx}">✕</span></span>'
    count = len([r for r in rows if r]) or len(rows)
    return (top(BACK, 'Кто играет?', 'шаг 1 из 3') +
      f'<div class="note">{em("PEOPLE")} Впишите имена <b>по кругу</b>, как сидите, или нажмите на имя ниже.</div>'
      '<div class="plist">' + ''.join(row(i, n) for i, n in enumerate(rows, 1)) + '</div>'
      '<div class="pair"><button class="btn sm ghost">+ Добавить</button><button class="btn sm ghost">Перемешать</button></div>'
      '<div class="lbl">Знакомые имена</div>'
      '<div class="tags">' + ''.join(tag(n) for n in MEMORY) + '</div>'
      f'<div class="grow"></div><p class="fnote">{count} игрока · каждый объяснит каждому</p>'
      '<button class="btn ink">ДАЛЕЕ: СЛОВАРИ →</button>')

S('Игроки: знакомые имена', 'Игра запоминает все имена, которые когда-либо вводили, и показывает их тегами. «Новая игра» начинается с пустых полей: нажмите на тег — имя встанет в первое свободное поле. От 2 до 12 игроков; пары «кто кому объясняет» игра составит сама.',
  players_screen(['', '', '', ''], set(), tap='Маша'))
S('Игроки: выбрали тегами', 'Выбранные теги подсвечены. Так же выглядит экран после «Повторить»: прошлые игроки уже выбраны. Повторное нажатие на выбранный тег убирает имя из списка.',
  players_screen(['Маша', 'Петя', 'Оля', 'Папа'], {'Маша', 'Петя', 'Оля', 'Папа'}, tap='Петя'))
S('Игроки: убрать и забыть', 'Петю убрали повторным нажатием — его поле исчезло, тег снова обычный. Крестик на теге забывает имя насовсем (здесь — «Дядя Ваня»); игроков в списке он не трогает.',
  players_screen(['Маша', 'Оля', 'Папа'], {'Маша', 'Оля', 'Папа'}, tapx='Дядя Ваня', gone='Дядя Ваня'))

# 3 Dictionaries
sel = {('nature',8),('nature',12),('food',8),('people',12),('sport',8),('science',12),('science',16),('tech',12),('history',12),('systems',12),('systems',16),('mind',12),('mind',16)}
rows = ['<div class="gr h"><span class="all">тема</span><span>6+</span><span>8+</span><span>12+</span><span>16+</span></div>']
for t in themes:
    cells = ''
    for a in (6, 8, 12, 16):
        c = 'na' if a not in t['ages'] else ('on' if (t['id'], a) in sel else '')
        cells += f'<span class="bx {c}"></span>'
    star = ' star' if t['id'] in ('systems', 'mind') else ''
    rows.append(f'<div class="gr{star}"><span class="th"><i class="e">{t["emoji"]}</i>{t["short"]}</span>{cells}</div>')
S('Словари', 'Сетка «тема × возраст»: можно отметить любые клетки. Нажатие на тему выбирает всю строку, на возраст — весь столбец. Выделенные темы «Системы» и «Мышление» — про то, как всё связано и как думать. Выбор запоминается до следующей игры.',
  top(BACK, 'Словари', 'шаг 2 из 3') +
  '<div class="dgrid">' + ''.join(rows) + '</div>'
  f'<div class="sum"><span>Выбрано: <b>13</b> · ≈ <b>3 900</b> слов</span><a>Сбросить</a></div>'
  '<div class="grow"></div>'
  '<button class="btn ink">ДАЛЕЕ: НАСТРОЙКИ →</button>')

# 4 Settings
S('Настройки', 'Язык слов (русский, английский или оба), число слов в шляпе, время на объяснение и дополнительное время на ответ: готовые варианты или своё значение. По умолчанию 60 секунд на объяснение и 10 секунд доп. времени. Всё запоминается до следующей игры.',
  top(BACK, 'Настройки', 'шаг 3 из 3') +
  f'<div class="dsum">{em("BOOKS")}<div><b>13 словарей</b><br>≈ 3 900 слов</div><a>Изменить</a></div>'
  f'<div class="lbl">{em("GLOBE")}Язык слов</div>'
  '<div class="chips c3"><span class="chip">Русский</span><span class="chip">English</span><span class="chip on">Оба</span></div>'
  f'<div class="lbl">{em("HATE")}Слов в шляпе</div>'
  '<div class="chips"><span class="chip">20</span><span class="chip">30</span><span class="chip on">40</span><span class="chip">60</span><span class="chip">100</span><span class="chip">Своё</span></div>'
  f'<div class="lbl">{em("TIMER")}Время на объяснение, с</div>'
  '<div class="chips"><span class="chip">20</span><span class="chip">30</span><span class="chip">45</span><span class="chip on">60</span><span class="chip">90</span><span class="chip">Своё</span></div>'
  f'<div class="lbl">{em("BELL")}Доп. время на ответ, с</div>'
  '<div class="chips"><span class="chip">Нет</span><span class="chip">5</span><span class="chip on">10</span><span class="chip">15</span><span class="chip">20</span><span class="chip">Своё</span></div>'
  f'<p class="hint">{em("ZIP")} не говорит · {em("HAND")} ещё отвечает</p>'
  '<div class="grow"></div><button class="btn ink">НАЧАТЬ ИГРУ</button>')

# 5 Phone handoff
S('Передача телефона', 'Тёмный экран означает, что слово скрыто. Время не пойдёт, пока объясняющий сам не нажмёт «Старт».',
  top(SP, 'Ход 5', 'в шляпе: 31') +
  band('grey', 'PAUSE', 'ВРЕМЯ СТОИТ', '0:30', 100) +
  f'<div class="spot"><div class="circle">{HATSVG}</div></div>'
  f'<p class="over">{em("PHONE")}ТЕЛЕФОН БЕРЁТ</p><h2 class="bigname">МАША</h2>' +
  roles(role('wait', 'SPEAK', 'МАША', 'объясняет'), role('wait', 'HAND', 'ПЕТЯ', 'отвечает')) +
  f'<div class="rules"><p>{em("SPEAK")}<span>Объясняй любыми словами</span></p>'
  f'<p>{em("NO")}<span>Нельзя: само слово, однокоренные, жесты</span></p>'
  f'<p>{em("SHH")}<span>Остальные молчат</span></p></div>'
  '<button class="btn gold">Я МАША — СТАРТ</button><a class="linkc mut">Пропустить ход</a>', 'dark')

# 6 Timer running
S('Ход: идёт время', f'{E["GO"]} Можно говорить и отвечать. «Угадано» — выпадает следующее слово. Пропустить слово нельзя: не можешь объяснить — объясняй до сигнала. Слово видно сразу на двух языках.',
  top(PAUSEBTN, 'Ход 5') + band('green', 'SPEAK', 'ОБЪЯСНЯЙ!', '0:23', 77) +
  roles(SPEAKS_OK('МАША'), ANSW_OK('ПЕТЯ')) + card('ВУЛКАН', 6, 'VOLCANO', 7) +
  meta('Угадано: <b>1</b>', 30) + SKIP_OK)

# 7 Last seconds
S('Ход: последние секунды', 'Всё как прежде, но цифры таймера красные: скоро сигнал.',
  top(PAUSEBTN, 'Ход 5') + band('green', 'HOURGLASS', 'СКОРО СИГНАЛ', '0:07', 23, ' hurry') +
  roles(SPEAKS_OK('МАША'), ANSW_OK('ПЕТЯ')) + card('ЛАБИРИНТ', 8, 'LABYRINTH', 9) +
  meta('Угадано: <b>2</b>', 29) + SKIP_OK, '')

# 8 Signal
S('Сигнал: только ответ', f'{E["BELL"]} Сигнал, экран оранжевый. Объясняющий молчит, отвечать ещё можно, пока идёт доп. время. Угадал — слово засчитано, ход окончен.',
  top(PAUSEBTN, 'Ход 5') + band('orange', 'BELL', 'СТОП! ТОЛЬКО ОТВЕТ', '0:08', 80) +
  roles(SPEAKS_NO('МАША'), ANSW_OK('ПЕТЯ')) + card('ИЗОБРЕ-<br>ТАТЕЛЬ', 7, 'INVENTOR', 8, True) +
  meta('Новых слов не будет', 28) +
  '<div class="actions one"><button class="btn ok">✓ УГАДАНО</button></div>', 't-orange')

# 9 Time is up
S('Двойной сигнал: время вышло', f'{E["BELL"]}{E["BELL"]} Двойной сигнал, экран красный: все молчат. Объясняющий отмечает, успели ли угадать последнее слово (вдруг не успел нажать).',
  top(SP, 'Ход 5') + band('red', 'ALARM', 'ВРЕМЯ ВЫШЛО', '0:00', 0) +
  roles(SPEAKS_NO('МАША'), ANSW_NO('ПЕТЯ')) + card('ИЗОБРЕ-<br>ТАТЕЛЬ', 7, 'INVENTOR', 8, True) +
  '<p class="ask">Успели угадать?</p>'
  '<div class="actions yn"><button class="btn no">✕ НЕТ<small>слово в шляпу</small></button><button class="btn ok">✓ ДА<small>засчитать</small></button></div>', 't-red')

# 10 Turn summary
S('Итог хода', 'Все слова хода; ошибочную отметку исправляют нажатием на строку. Очки отдельно: 🗣️ +3 за объяснение, 🙋 +3 за ответы. Общего рейтинга здесь нет.',
  top(SP, 'Итог хода 5', 'в шляпе: 28') + band('ink', 'DONE', 'ХОД ОКОНЧЕН', '0:00') +
  roles(f'<div class="role pts">{em("SPEAK")}<div><div class="nm">МАША</div><div class="st">+3</div></div></div>',
        f'<div class="role pts">{em("HAND")}<div><div class="nm">ПЕТЯ</div><div class="st">+3</div></div></div>') +
  '<div class="list">'
  '<div class="row"><span>СЕКРЕТ<small>SECRET</small></span><span class="pill ok">✓ угадано</span></div>'
  '<div class="row"><span>ВУЛКАН<small>VOLCANO</small></span><span class="pill ok">✓ угадано</span></div>'
  '<div class="row"><span>ЛАБИРИНТ<small>LABYRINTH</small></span><span class="pill ok">✓ угадано</span></div>'
  '<div class="row"><span>ИЗОБРЕТАТЕЛЬ<small>INVENTOR</small></span><span class="pill back">↩ в шляпу</span></div>'
  '</div><p class="fnote">Ошиблись? Нажмите на слово.</p><div class="grow"></div>'
  f'<p class="next">Дальше: {em("SPEAK")}<b>ПЕТЯ</b> → {em("HAND")}<b>ОЛЯ</b></p>'
  '<button class="btn ink">ПЕРЕДАТЬ ТЕЛЕФОН → ПЕТЯ</button>')

# 11 Pause
S('Пауза', 'Время стоит, слово спрятано. Пауза включается и сама, если телефон заблокировался или игру свернули.',
  top(SP, 'Ход 5') + band('grey', 'PAUSE', 'ПАУЗА', '0:14', 47) +
  roles(role('wait', 'PAUSE', 'МАША', 'пауза'), role('wait', 'PAUSE', 'ПЕТЯ', 'пауза')) +
  f'<div class="wordcard closed">{HATSVG}<p>Слово скрыто</p></div>'
  '<button class="btn ink">ПРОДОЛЖИТЬ ХОД</button>'
  '<div class="pair"><button class="btn sm ghost">Закончить ход</button><button class="btn sm ghost">Завершить игру</button></div>')

# 12 Results
S('Результаты', 'Вместо номеров мест — медали 🥇🥈🥉, остальным — цветы 🌸. По экрану всё время сыплется конфетти. Очки за объяснение и за ответы — в отдельных столбцах, место — по сумме, жёлтым отмечены лучшие в каждом столбце. «Повторить» открывает настройку с теми же игроками и настройками.',
  confetti() + top(SP, 'Игра окончена', '40 слов · 14 ходов') +
  f'<div class="grow col win">{HATSVG}<p class="over">{em("TROPHY")}ПЕРВОЕ МЕСТО</p><h2>МАША</h2></div>'
  '<div class="table">'
  f'<div class="tr h"><i></i><b style="font-size:12px;font-weight:700">игрок</b><span>{em("SPEAK")}</span><span>{em("HAND")}</span><span style="font-size:12px">всего</span></div>'
  '<div class="tr"><i class="md">&#x1F947;</i><b>Маша</b><span><span class="mx">13</span></span><span>10</span><strong>23</strong></div>'
  '<div class="tr"><i class="md">&#x1F948;</i><b>Петя</b><span>10</span><span><span class="mx">12</span></span><strong>22</strong></div>'
  '<div class="tr"><i class="md">&#x1F949;</i><b>Оля</b><span>9</span><span>10</span><strong>19</strong></div>'
  '<div class="tr"><i class="md">&#x1F338;</i><b>Папа</b><span>8</span><span>8</span><strong>16</strong></div>'
  '</div>'
  f'<p class="tnote">{em("SPEAK")} объяснил · {em("HAND")} угадал</p>'
  '<button class="btn ink">ПОВТОРИТЬ<small>те же игроки, словари и настройки</small></button><button class="btn ghost">НОВАЯ ИГРА</button>', 'party')

# 13 How to play
S('Как играть', 'Короткие правила теми же значками и цветами, что и в игре.',
  top(BACK, 'Как играть') +
  '<div class="steps">'
  f'<div class="step w">{em("PHONE")}<div><b>Возьми телефон</b>Нажми «Старт». Слово видишь только ты.</div></div>'
  f'<div class="step g">{em("GO")}<div><b>Объясняй!</b><i class="e inl">{E["SPEAK"]}</i> говорит, <i class="e inl">{E["HAND"]}</i> отвечает. Угадал — жми «Угадано».</div></div>'
  f'<div class="step o">{em("BELL")}<div><b>Сигнал — только ответ</b><i class="e inl">{E["ZIP"]}</i> объясняющий молчит, <i class="e inl">{E["HAND"]}</i> ещё можно ответить.</div></div>'
  f'<div class="step r">{em("ALARM")}<div><b>Двойной сигнал — стоп</b><i class="e inl">{E["ZIP"]}</i><i class="e inl">{E["ZIP"]}</i> все молчат. Отметь: успели угадать или нет.</div></div>'
  '</div>'
  f'<div class="rules" style="border-color:var(--line);background:var(--card)"><p>{em("SPEAK")}<span>Можно: любые слова, описания, примеры</span></p>'
  f'<p>{em("NO")}<span>Нельзя: само слово, однокоренные, жесты</span></p>'
  f'<p>{em("HATE")}<span>Не угадали — слово остаётся в шляпе</span></p></div>'
  f'<div class="note"><b>Очки:</b> {em("SPEAK")} +1 за каждое объяснённое слово, {em("HAND")} +1 за каждое угаданное.</div>'
  '<div class="grow"></div><button class="btn ink">ПОНЯТНО</button>')

SVGDEFS = '''<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="hat" viewBox="0 0 200 150">
    <ellipse cx="100" cy="122" rx="96" ry="22" fill="#14121A"/>
    <path d="M46 122 L38 30 Q100 6 162 30 L154 122 Q100 142 46 122Z" fill="#14121A"/>
    <ellipse cx="100" cy="30" rx="62" ry="15" fill="#2E2A38"/>
    <path d="M44 98 Q100 118 156 98 L154 122 Q100 142 46 122Z" fill="#F5B82E"/>
    <path d="M57 50 L60 90" stroke="#fff" stroke-opacity=".22" stroke-width="7" stroke-linecap="round" fill="none"/>
  </symbol>
  <symbol id="snd" viewBox="0 0 24 24">
    <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>
    <path d="M16 8.5a5 5 0 0 1 0 7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>
  </symbol>
</svg>'''

HEAD = f'''<header class="head">
  <h1><svg><use href="#hat"/></svg>Шляпа — раскадровка экранов</h1>
  <p>{len(screens)} экранов в порядке игры, под каждым — что на нём происходит. Ссылка «на весь экран» открывает экран в размер телефона (назад — кнопкой браузера).</p>
  <div class="legend">
    <span>{em("SPEAK")}говорит, объясняет</span>
    <span>{em("HAND")}отвечает, угадывает</span>
    <span>{em("ZIP")}молчит: нельзя</span>
  </div>
  <div class="flow">
    <div class="ph w"><b>{em("PHONE")} Передача телефона</b>{em("PAUSE")} время стоит, слово скрыто</div>
    <div class="ph g"><b>{em("GO")} Объясняй! (например, 30 с)</b>{em("SPEAK")} говорит · {em("HAND")} отвечает</div>
    <div class="sig">{em("BELL")}<br>сигнал</div>
    <div class="ph o"><b>{em("ORANGE")} Только ответ (например, 10 с)</b>{em("ZIP")} не говорит · {em("HAND")} отвечает</div>
    <div class="sig">{em("BELL")}{em("BELL")}<br>двойной</div>
    <div class="ph r"><b>{em("RED")} Время вышло</b>{em("ZIP")} · {em("ZIP")} успели угадать: да / нет?</div>
    <div class="ph w"><b>{em("DONE")} Итог хода</b>проверяем слова, телефон — дальше</div>
  </div>
</header>'''

frames = []
for i, (title, desc, body, cls) in enumerate(screens, 1):
    frames.append(f'''<div class="frame">
  <div class="ttl"><span class="n">{i}</span><b>{title}</b><a href="#s{i}">на весь экран</a></div>
  <section class="phone" id="s{i}"><div class="scr {cls}">{body}</div></section>
  <p class="desc">{desc}</p>
</div>''')

html = f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="only light">
<title>Шляпа — раскадровка экранов</title>
<style>{CSS}</style>
</head>
<body>
{SVGDEFS}
{HEAD}
<main class="board">
{chr(10).join(frames)}
</main>
</body>
</html>
'''
open(OUT, 'w', encoding='utf-8').write(html)
print('screens:', len(screens), 'bytes:', len(html.encode()))
