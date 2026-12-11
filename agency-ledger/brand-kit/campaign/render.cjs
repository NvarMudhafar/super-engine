// Folio pilot posts in the campaign style: six posts in English, Sorani and Arabic.
// Builds HTML in src/ and renders 1080 x 1350 (4:5) PNGs in png/ with Playwright.
//
//   node brand-kit/campaign/render.cjs            (from agency-ledger/)
//   node brand-kit/campaign/render.cjs p3-owes    (one post, three languages)
//
// All words come from copy.cjs.
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const { posts, stamp: STAMP } = require('./copy.cjs');
const { esc, fmt, LANGS, DIR } = require('./lib.cjs');

const HERE = __dirname;
const KIT = path.join(HERE, '..');
const SRC = path.join(HERE, 'src');
const PNG = path.join(HERE, 'png');
fs.mkdirSync(SRC, { recursive: true });
fs.mkdirSync(PNG, { recursive: true });
const W = 1080, H = 1350;

const C = {
  teal: '#0C5E57', deep: '#0B2A27', apricot: '#F0956A', mint: '#DCEFE9', cloud: '#F5F7F6',
  muted: '#4E6461', line: '#E6ECEA', border: '#D5DEDB', teal800: '#0A4A45', teal600: '#127065',
};
const read = (p) => fs.readFileSync(p, 'utf8');
const LOGO = { en: 'horizontal', ckb: 'sorani-first', ar: 'arabic-first' };
const logo = (lang, variant, recolour) => {
  let s = read(path.join(KIT, 'logo/svg', `folio-${LOGO[lang]}-${variant}.svg`)).replace(/<title>.*?<\/title>/, '');
  if (recolour) s = s.replace(/#000000/g, recolour);
  return s;
};
const icon = (name) => read(path.join(KIT, 'icons', `icon-${name}.svg`)).replace(/<title>.*?<\/title>/, '').replace(/ role="img"/, ' aria-hidden="true"');

const fontDir = path.relative(SRC, path.join(KIT, 'fonts')).split(path.sep).join('/');
const BASE = `
@font-face{font-family:Manrope;src:url("${fontDir}/Manrope%5Bwght%5D.ttf") format("truetype");font-weight:200 800}
@font-face{font-family:"Noto Kufi Arabic";src:url("${fontDir}/NotoKufiArabic%5Bwght%5D.ttf") format("truetype");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{font-family:Manrope,sans-serif;color:${C.deep};-webkit-font-smoothing:antialiased;font-weight:500}
:lang(ckb),:lang(ar){font-family:"Noto Kufi Arabic",sans-serif}
.num{font-family:Manrope;font-variant-numeric:tabular-nums lining-nums;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.code{font-family:Manrope;font-weight:700;letter-spacing:.06em;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.folio{font-family:Manrope;font-weight:700;letter-spacing:.06em}
.logo svg{display:block;width:auto}
.page{--f:84px;position:relative;width:${W}px;height:${H}px;overflow:hidden;display:flex;flex-direction:column;padding:92px 80px 68px;
  clip-path:polygon(0 0,calc(100% - var(--f)) 0,100% var(--f),100% 100%,0 100%)}
.flap{position:absolute;top:0;right:0;width:var(--f);height:var(--f);background:var(--flap,${C.apricot});clip-path:polygon(0 0,0 100%,100% 100%);z-index:3}
.hd{direction:ltr;text-align:left;font-size:26px}
.ft{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:26px;font-weight:600}
.ft .logo svg{height:62px}
:lang(ckb) .ft .logo svg,:lang(ar) .ft .logo svg{height:80px}
p{text-wrap:balance}
`;
// Grow or shrink an element's font until it fills its parent's content width (capped by data-max).
const FIT = `<script>
document.fonts.ready.then(()=>{document.querySelectorAll('[data-fit]').forEach(el=>{
const box=el.parentElement,cs=getComputedStyle(box),Wd=box.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
let lo=20,hi=+(el.dataset.max||900);for(let i=0;i<24;i++){const m=(lo+hi)/2;el.style.fontSize=m+'px';(el.scrollWidth<=Wd*(+el.dataset.fit||1))?lo=m:hi=m}el.style.fontSize=lo+'px'});
document.body.dataset.ready=1})
</script>`;
const doc = (lang, cls, css, inner) => `<!DOCTYPE html>
<html lang="${lang}" dir="${DIR[lang]}"><head><meta charset="utf-8"><title>Folio pilot ${cls}</title>
<style>${BASE}${css}</style></head><body><div class="page ${cls}"><div class="flap"></div>
${inner}
</div>${FIT}</body></html>`;
const hd = (n) => `<header class="hd"><span class="folio">F·${n}</span></header>`;
const ft = (lang, variant, recolour) => `<footer class="ft"><span class="logo">${logo(lang, variant, recolour)}</span><span class="num">folioiraq.com</span></footer>`;
const R = (sel) => `:lang(ckb) ${sel},:lang(ar) ${sel}`;

// ------------------------------------------------------------------ 01 · apricot, dollars stay dollars
const p1 = (p, lang, t) => doc(lang, 'p1', `
.p1{--flap:${C.deep};background-color:${C.apricot};
  background-image:linear-gradient(rgba(11,42,39,.2),rgba(11,42,39,.2)),repeating-linear-gradient(180deg,transparent 0 53px,rgba(11,42,39,.11) 53px 54px);
  background-size:2px 100%,100% 100%;background-repeat:no-repeat,repeat;background-position:var(--mx) 0,0 0;padding-inline-start:196px}
[dir=ltr] .p1{--mx:156px}[dir=rtl] .p1{--mx:calc(100% - 158px)}
.big{margin-top:auto;font-size:136px;font-weight:800;line-height:.97;letter-spacing:-.045em}
${R('.big')}{font-size:96px;line-height:1.5;letter-spacing:0}
:lang(ckb) .big{font-size:90px}
.pair{display:flex;flex-wrap:wrap;gap:18px;margin-top:64px;font-size:48px;font-weight:800}
.pair .num{background:#fff;padding:14px 28px;border-radius:14px}
.note{margin-top:28px;font-size:36px;font-weight:700;line-height:1.3}
${R('.note')}{font-size:34px;line-height:1.75}
.ft{margin-top:auto}`,
`${hd(p.n)}
<p class="big">${fmt(t.head)}</p>
<div class="pair"><span class="num">$412.00</span><span class="num">150,000 IQD</span></div>
<p class="note">${fmt(t.sub)}</p>
${ft(lang, 'black', C.deep)}`);

// ------------------------------------------------------------------ 02 · white, giant profit
const p2 = (p, lang, t) => doc(lang, 'p2', `
.p2{background:#fff}
.hd .folio{color:${C.teal}}
.lab{margin-top:auto;font-size:42px;font-weight:700;color:${C.muted}}
${R('.lab')}{font-size:40px}
.fig{margin-top:28px}
.hero{white-space:nowrap;line-height:.86;font-weight:800;letter-spacing:-.055em;color:${C.teal};display:inline-block;direction:ltr;font-family:Manrope}
.hero small{font-size:.3em;letter-spacing:-.02em;vertical-align:.95em;margin-left:.06em}
.rule{border-top:7px solid ${C.teal};border-bottom:7px solid ${C.teal};height:23px;margin-top:36px}
.meta{display:flex;justify-content:space-between;align-items:baseline;gap:24px;margin-top:28px;font-size:32px}
.meta b{font-weight:800}
.claim{margin-top:auto;font-size:68px;font-weight:800;line-height:1.06;letter-spacing:-.025em}
${R('.claim')}{font-size:60px;line-height:1.55;letter-spacing:0}
.ft{margin-top:56px}`,
`${hd(p.n)}
<p class="lab">${fmt(t.label)}</p>
<div class="fig"><span class="hero" data-fit="1">+$44<small>.00</small></span></div>
<div class="rule"></div>
<div class="meta"><span class="code">${p.route[lang]}</span><span>${esc(t.price)} <b class="num">$412.00</b> · ${esc(t.cost)} <b class="num">$368.00</b></span></div>
<p class="claim">${fmt(t.claim)}</p>
${ft(lang, 'positive')}`);

// ------------------------------------------------------------------ 03 · apricot, who owes you
const p3 = (p, lang, t) => doc(lang, 'p3', `
.p3{--flap:${C.deep};background:${C.apricot}}
.hw{margin-top:auto}
.h{white-space:nowrap;display:inline-block;font-weight:800;line-height:1;letter-spacing:-.045em}
${R('.h')}{line-height:1.4;letter-spacing:0}
.card{margin-top:auto;background:#fff;border-radius:22px;padding:30px 36px 8px}
.ch{display:flex;justify-content:space-between;align-items:baseline;gap:20px;padding-bottom:18px;border-bottom:6px double ${C.deep};font-size:30px;font-weight:700;color:${C.muted}}
${R('.ch')}{font-size:28px;padding-bottom:10px}
.ch b{color:${C.deep};font-size:40px;font-weight:800}
.r{display:flex;align-items:center;gap:24px;padding:30px 0;border-bottom:2px solid ${C.line};font-size:40px;font-weight:700}
${R('.r')}{font-size:37px;padding:22px 0}
.r:last-child{border-bottom:0}
.r .nm{flex:1}
.r .amt{font-weight:800;font-size:42px}
.pill{display:inline-flex;align-items:center;gap:10px;background:${C.teal};color:#fff;border-radius:999px;padding:10px 24px 10px 18px;font-size:26px;font-weight:700;line-height:1.3}
[dir=rtl] .pill{padding:8px 18px 8px 24px}
.pill svg{width:30px;height:30px;flex:none}
.sub{margin-top:42px;font-size:44px;font-weight:800;line-height:1.18;letter-spacing:-.015em}
${R('.sub')}{font-size:38px;line-height:1.7;letter-spacing:0}
.ft{margin-top:56px}`,
`${hd(p.n)}
<div class="hw"><span class="h" data-fit="1" data-max="${lang === 'en' ? 190 : 200}">${fmt(t.head)}</span></div>
<div class="card">
<div class="ch"><span>${esc(t.total)}</span><b><span class="num">${p.totals[0]}</span> · <span class="num">${p.totals[1]}</span></b></div>
${t.names.map((nm, i) => `<div class="r"><span class="nm">${esc(nm)}</span><span class="num amt">${p.amounts[i]}</span><span class="pill">${icon('reminder')}${esc(t.remind)}</span></div>`).join('\n')}
</div>
<p class="sub">${fmt(t.sub)}</p>
${ft(lang, 'black', C.deep)}`);

// ------------------------------------------------------------------ 04 · cloud, the PAID stamp
const stampSvg = (w, h) => `<svg class="stamp" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
<defs><filter id="ink" x="-4%" y="-4%" width="108%" height="108%">
<feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" seed="11" result="n"/>
<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 4.4" result="m"/>
<feComposite in="SourceGraphic" in2="m" operator="in" result="c"/>
<feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="5" result="w"/>
<feDisplacementMap in="c" in2="w" scale="4"/>
</filter></defs>
<g filter="url(#ink)" fill="${C.teal}">
<rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="20" fill="none" stroke="${C.teal}" stroke-width="8"/>
<rect x="22" y="22" width="${w - 44}" height="${h - 44}" rx="11" fill="none" stroke="${C.teal}" stroke-width="3"/>
<text x="${w / 2}" y="${h * 0.47}" text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${Math.round(h * 0.385)}" letter-spacing="10">${STAMP.en}</text>
<text x="${w / 2}" y="${h * 0.68}" text-anchor="middle" direction="rtl" font-family="Noto Kufi Arabic" font-weight="700" font-size="${Math.round(h * 0.125)}">${STAMP.ckb} · ${STAMP.ar}</text>
<text x="${w / 2}" y="${h * 0.86}" text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${Math.round(h * 0.1)}" letter-spacing="4">${STAMP.date}</text>
</g></svg>`;
const p4 = (p, lang, t) => doc(lang, 'p4', `
.p4{background:${C.cloud}}
.qw{margin-top:30px}
.q{white-space:nowrap;display:inline-block;font-weight:800;line-height:1.05;letter-spacing:-.035em}
${R('.q')}{line-height:1.5;letter-spacing:0}
.when{margin-top:10px;font-size:46px;font-weight:700;color:${C.muted}}
${R('.when')}{font-size:40px;margin-top:0}
.sheet{position:relative;margin-top:auto;background:#fff;border:1px solid ${C.border};border-radius:12px;padding:32px 40px 26px;font-size:27px;box-shadow:0 2px 0 ${C.border}}
.sh{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:16px;border-bottom:2px solid ${C.deep};margin-bottom:6px;font-size:30px;font-weight:800}
${R('.sh')}{font-size:28px;padding-bottom:8px}
.r{display:flex;justify-content:space-between;align-items:baseline;padding:12px 0;border-bottom:1px solid ${C.line}}
${R('.r')}{font-size:25px;padding:7px 0}
.r span:first-child{color:${C.muted}}
.tot{display:flex;justify-content:space-between;align-items:baseline;padding-top:16px;font-weight:800;font-size:36px}
${R('.tot')}{font-size:32px;padding-top:10px}
.tot .num{border-bottom:6px double ${C.deep};padding-bottom:4px;font-size:36px}
.sheet{margin-bottom:124px}
.stamp{position:absolute;left:50%;bottom:-118px;transform:translateX(-50%) rotate(-9deg);mix-blend-mode:multiply;opacity:.9}
.claim{margin-top:auto;font-size:50px;font-weight:800;line-height:1.14;letter-spacing:-.02em}
${R('.claim')}{font-size:44px;line-height:1.65;letter-spacing:0}
.ft{margin-top:48px}`,
`${hd(p.n)}
<div class="qw"><span class="q" data-fit="1" data-max="${lang === 'en' ? 116 : 104}">${fmt(t.quote)}</span></div>
<p class="when">${fmt(t.when)}</p>
<div class="sheet">
<div class="sh"><span>${esc(t.name)} · <span class="code">${p.route[lang]}</span></span><span class="code">B-1042</span></div>
${t.rows.map((r, i) => `<div class="r"><span>${fmt(r)}</span><span class="num">${p.amounts[i]}</span></div>`).join('\n')}
<div class="tot"><span>${esc(t.total)}</span><span class="num">$0.00</span></div>
${stampSvg(350, 222)}
</div>
<p class="claim">${fmt(t.claim)}</p>
${ft(lang, 'positive')}`);

// ------------------------------------------------------------------ 05 · deep, the invoice
const p5 = (p, lang, t) => doc(lang, 'p5', `
.p5{background:${C.deep};color:#fff}
.hd{color:${C.mint}}
.h{margin-top:40px;font-size:96px;font-weight:800;line-height:1;letter-spacing:-.04em}
${R('.h')}{font-size:66px;line-height:1.5;letter-spacing:0}
.sub{margin-top:24px;font-size:36px;line-height:1.38;color:${C.mint};font-weight:600}
${R('.sub')}{font-size:30px;line-height:1.75;margin-top:10px}
.inv{margin-top:auto;background:#fff;color:${C.deep};border-radius:10px;padding:38px 44px 24px;font-size:27px}
${R('.inv')}{font-size:25px;padding:30px 40px 18px}
.p5 .sub{margin-bottom:36px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}
.ph{border:2px dashed ${C.border};border-radius:8px;width:236px;height:92px;display:grid;place-items:center;color:${C.muted};font-size:20px;font-weight:800;letter-spacing:.12em}
${R('.ph')}{letter-spacing:0;font-size:24px;font-weight:700}
.ttl{text-align:end}
.ttl b{display:block;font-size:34px;font-weight:800}
${R('.ttl b')}{font-size:30px}
.ttl > span{color:${C.muted};font-size:24px}
.to{margin-top:22px;color:${C.muted};font-size:25px}
.to b{color:${C.deep};font-weight:700}
.lines{margin-top:16px;border-top:2px solid ${C.deep}}
.ln{display:flex;justify-content:space-between;align-items:baseline;padding:13px 0;border-bottom:1px solid ${C.line}}
${R('.ln')}{padding:8px 0}
.tt{display:flex;justify-content:space-between;align-items:baseline;padding-top:14px;font-weight:800;font-size:29px}
${R('.tt')}{padding-top:8px;font-size:27px}
.tt .num{font-size:30px}
.tt + .tt{padding-top:6px}
.tt .dbl{border-bottom:5px double ${C.deep};padding-bottom:3px}
.cred{margin-top:22px;font-size:19px;color:${C.muted};text-align:center}
.ft{margin-top:46px;color:${C.mint}}`,
`${hd(p.n)}
<p class="h">${fmt(t.head)}</p>
<p class="sub">${fmt(t.sub)}</p>
<div class="inv">
<div class="top"><span class="ph">${esc(t.logo)}</span><span class="ttl"><b>${fmt(t.invoice)}</b><span>${fmt(t.date)}</span></span></div>
<p class="to">${esc(t.billTo)} <b>${esc(t.name)}</b></p>
<div class="lines">
<div class="ln"><span>${esc(t.lines[0])} · <span class="code">${p.route[lang]}</span></span><span class="num">$412.00</span></div>
<div class="ln"><span>${esc(t.lines[1])}</span><span class="num">150,000 IQD</span></div>
</div>
<div class="tt"><span>${esc(t.totals[0])}</span><span class="num dbl">$412.00</span></div>
<div class="tt"><span>${esc(t.totals[1])}</span><span class="num dbl">150,000 IQD</span></div>
<p class="cred">${fmt(t.credit)}</p>
</div>
${ft(lang, 'reverse')}`);

// ------------------------------------------------------------------ 06 · apricot, 14 days free
const p6 = (p, lang, t) => doc(lang, 'p6', `
.p6{--flap:${C.deep};background:${C.apricot}}
.row{margin-top:auto;display:flex;align-items:flex-end;gap:30px}
.n14{font-family:Manrope;font-weight:800;font-size:580px;line-height:.73;letter-spacing:-.065em;direction:ltr;margin-inline-start:-14px}
.days{font-size:104px;font-weight:800;line-height:.94;letter-spacing:-.04em;padding-bottom:4px}
${R('.days')}{font-size:86px;line-height:1.35;letter-spacing:0;padding-bottom:0;margin-bottom:-18px}
.rule{height:23px;border-top:7px solid ${C.deep};border-bottom:7px solid ${C.deep};margin-top:44px}
.sub{margin-top:34px;font-size:42px;font-weight:700;line-height:1.28}
${R('.sub')}{font-size:36px;line-height:1.75;margin-top:24px}
.visit{margin-top:12px;font-size:42px;font-weight:800;line-height:1.28}
${R('.visit')}{font-size:36px;line-height:1.75;margin-top:4px}
.cta{margin-top:auto;background:#fff;border-radius:20px;padding:30px 36px;display:flex;justify-content:space-between;align-items:center;gap:24px}
.cta b{font-size:38px;font-weight:800;line-height:1.25;text-wrap:balance}
${R('.cta b')}{font-size:32px;line-height:1.6}
.wa{text-align:end;flex:none}
.wa small{display:block;font-size:22px;color:${C.muted};font-weight:700;letter-spacing:.02em}
.wa .num{font-size:44px;font-weight:800;color:${C.teal}}
.ft{margin-top:44px}`,
`${hd(p.n)}
<div class="row"><span class="n14">14</span><span class="days">${fmt(t.days)}</span></div>
<div class="rule"></div>
<p class="sub">${fmt(t.sub)}</p>
<p class="visit">${fmt(t.visit)}</p>
<div class="cta"><b>${esc(t.cta)}</b><span class="wa"><small>${esc(t.wa)}</small><span class="num">+964 771 771 9191</span></span></div>
${ft(lang, 'black', C.deep)}`);

const TPL = { 'p1-dollars': p1, 'p2-profit': p2, 'p3-owes': p3, 'p4-paid': p4, 'p5-invoice': p5, 'p6-trial': p6 };

(async () => {
  const only = process.argv[2];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (const p of posts) {
    if (only && !p.id.startsWith(only)) continue;
    for (const lang of LANGS) {
      const name = `${p.id}-${lang}`;
      const file = path.join(SRC, `${name}.html`);
      fs.writeFileSync(file, TPL[p.id](p, lang, p[lang]));
      await page.goto(pathToFileURL(file).href);
      await page.waitForSelector('body[data-ready]');
      const over = await page.evaluate(() => [...document.querySelectorAll('.page *')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').length);
      await page.screenshot({ path: path.join(PNG, `${name}.png`) });
      console.log('made', name, over ? `(${over} clipped)` : '');
    }
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
