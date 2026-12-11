// Folio campaign-style explorations: louder social posts for marketing only.
// Builds HTML in src/ and renders 1080 x 1080 PNGs in png/ with Playwright.
//
//   node brand-kit/explorations/render.cjs          (from agency-ledger/)
//
// These are proposals for review, not part of the approved kit yet.
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const HERE = __dirname;
const KIT = path.join(HERE, '..');
const SRC = path.join(HERE, 'src');
const PNG = path.join(HERE, 'png');
fs.mkdirSync(SRC, { recursive: true });
fs.mkdirSync(PNG, { recursive: true });
const read = (p) => fs.readFileSync(p, 'utf8');
const logo = (name, recolour) => {
  let s = read(path.join(KIT, 'logo/svg', `folio-${name}.svg`)).replace(/<title>.*?<\/title>/, '');
  if (recolour) s = s.replace(/#000000/g, recolour);
  return s;
};

const C = {
  teal: '#0C5E57', deep: '#0B2A27', apricot: '#F0956A', mint: '#DCEFE9', cloud: '#F5F7F6',
  muted: '#4E6461', a700: '#A6532C', line: '#E6ECEA', border: '#D5DEDB', teal800: '#0A4A45', teal600: '#127065',
};

const fontDir = path.relative(SRC, path.join(KIT, 'fonts')).split(path.sep).join('/');
const BASE = `
@font-face{font-family:Manrope;src:url("${fontDir}/Manrope%5Bwght%5D.ttf") format("truetype");font-weight:200 800}
@font-face{font-family:"Noto Kufi Arabic";src:url("${fontDir}/NotoKufiArabic%5Bwght%5D.ttf") format("truetype");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1080px;overflow:hidden}
body{font-family:Manrope,sans-serif;color:${C.deep};-webkit-font-smoothing:antialiased;font-weight:500}
:lang(ckb),:lang(ar){font-family:"Noto Kufi Arabic",sans-serif}
.num{font-family:Manrope;font-variant-numeric:tabular-nums lining-nums;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.code{font-family:Manrope;font-weight:700;letter-spacing:.06em;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.folio{font-family:Manrope;font-weight:700;letter-spacing:.06em;font-variant-numeric:tabular-nums}
.logo svg{display:block;width:auto}
.page{position:relative;width:1080px;height:1080px;overflow:hidden;clip-path:polygon(0 0,calc(100% - var(--f,72px)) 0,100% var(--f,72px),100% 100%,0 100%)}
.flap{position:absolute;top:0;right:0;width:var(--f,72px);height:var(--f,72px);background:var(--flap,${C.apricot});clip-path:polygon(0 0,0 100%,100% 100%);z-index:3}
.dbl{display:inline-block;background:linear-gradient(currentColor,currentColor) left bottom 14px/100% var(--r,6px) no-repeat,linear-gradient(currentColor,currentColor) left bottom/100% var(--r,6px) no-repeat}
`;
// Grow or shrink an element's font until it fills its parent's content width.
const FIT = `<script>
document.fonts.ready.then(()=>{document.querySelectorAll('[data-fit]').forEach(el=>{
const box=el.parentElement,cs=getComputedStyle(box),W=box.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
let lo=20,hi=900;for(let i=0;i<24;i++){const m=(lo+hi)/2;el.style.fontSize=m+'px';(el.scrollWidth<=W*(+el.dataset.fit||1))?lo=m:hi=m}el.style.fontSize=lo+'px'});
document.body.dataset.ready=1})
</script>`;
const doc = (lang, dir, css, body) => `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>Folio exploration</title>
<style>${BASE}${css}</style></head><body>${body}${FIT}</body></html>`;

// ------------------------------------------------------------------ A1 · giant figure, white
const giantUsd = () => doc('en', 'ltr', `
.page{background:#fff;padding:64px 56px 56px;display:flex;flex-direction:column}
header{display:flex;gap:18px;align-items:baseline;font-size:26px;color:${C.muted}}
header .folio{color:${C.teal}}
.k{margin-top:auto;font-size:36px;font-weight:700;color:${C.muted}}
.fig{margin-top:34px}
.hero{white-space:nowrap;line-height:.86;font-weight:800;letter-spacing:-.055em;color:${C.teal};display:inline-block}
.hero small{font-size:.3em;letter-spacing:-.02em;vertical-align:.95em;margin-left:.06em}
.rule{border-top:6px solid ${C.teal};border-bottom:6px solid ${C.teal};height:20px;margin-top:30px}
.meta{display:flex;justify-content:space-between;margin-top:26px;font-size:30px}
.meta b{font-weight:700}
.claim{margin-top:auto;font-size:52px;font-weight:800;line-height:1.08;letter-spacing:-.02em;max-width:900px}
footer{margin-top:34px;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:${C.muted}}
footer .logo svg{height:58px}`,
`<div class="page"><div class="flap"></div>
<header><span class="folio">F·01</span><span>Agency maths</span></header>
<p class="k">Profit on one ticket</p>
<div class="fig"><span class="hero num" data-fit="1">+$44<small>.00</small></span></div>
<div class="rule"></div>
<div class="meta"><span class="code">EBL → IST</span><span>Price <b class="num">$412.00</b> · Cost <b class="num">$368.00</b></span></div>
<p class="claim">Known at the counter, before the customer left.</p>
<footer><span class="logo">${logo('horizontal-positive')}</span><span class="num">folioiraq.com</span></footer>
</div>`);

// ------------------------------------------------------------------ A2 · giant figure, teal, dinars
const giantIqd = () => doc('en', 'ltr', `
.page{background-color:${C.teal};background-image:repeating-linear-gradient(180deg,transparent 0 47px,${C.teal800} 47px 48px);color:#fff;padding:64px 56px 56px;display:flex;flex-direction:column}
header{display:flex;gap:18px;align-items:baseline;font-size:26px;color:${C.mint}}
.k{margin-top:auto;font-size:36px;font-weight:700;color:${C.mint}}
.hero{white-space:nowrap;line-height:.9;font-weight:800;letter-spacing:-.05em;display:inline-block}
.cur{display:flex;justify-content:space-between;align-items:baseline;margin-top:20px;padding-top:20px;border-top:6px double ${C.mint};font-size:44px;font-weight:800}
.cur span{color:${C.mint};font-weight:600;font-size:32px}
.claim{margin-top:56px;font-size:56px;font-weight:800;line-height:1.05;letter-spacing:-.02em}
footer{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:${C.mint}}
footer .logo svg{height:58px}`,
`<div class="page"><div class="flap"></div>
<header><span class="folio">F·02</span><span>Agency maths</span></header>
<p class="k">Profit this week, in dinars</p>
<div><span class="hero num" data-fit="1">+1,240,000</span></div>
<div class="cur"><b>IQD</b><span>never added to dollars</span></div>
<p class="claim">Dinars stay dinars.</p>
<footer><span class="logo">${logo('horizontal-reverse')}</span><span class="num">folioiraq.com</span></footer>
</div>`);

// ------------------------------------------------------------------ B1 · apricot ground
const apricot = () => doc('en', 'ltr', `
.page{--flap:${C.deep};background-color:${C.apricot};background-image:linear-gradient(rgba(11,42,39,.18),rgba(11,42,39,.18)),repeating-linear-gradient(180deg,transparent 0 47px,rgba(11,42,39,.12) 47px 48px);background-size:2px 100%,100% 100%;background-position:150px 0,0 0;background-repeat:no-repeat,repeat;padding:72px 72px 56px 190px;display:flex;flex-direction:column}
header{font-size:26px;color:${C.deep}}
.big{margin-top:auto;font-size:118px;font-weight:800;line-height:.98;letter-spacing:-.04em}
.pair{display:flex;gap:18px;margin-top:56px;align-items:center;font-size:44px;font-weight:800}
.pair span{background:#fff;padding:14px 24px;border-radius:14px}
.pair i{font-style:normal;font-size:34px;font-weight:700}
.note{margin-top:22px;font-size:30px;font-weight:600}
footer{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:24px;font-weight:600}
footer .logo svg{height:58px}`,
`<div class="page"><div class="flap"></div>
<header><span class="folio">F·03</span></header>
<p class="big">Dollars stay dollars. Dinars stay dinars.</p>
<div class="pair"><span class="num">$412.00</span><i>·</i><span class="num">150,000 IQD</span></div>
<p class="note">Two balances, side by side. Never one wrong total.</p>
<footer><span class="logo">${logo('horizontal-black', C.deep)}</span><span class="num">folioiraq.com</span></footer>
</div>`);

// ------------------------------------------------------------------ C1 · stamp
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
<text x="${w / 2}" y="${h * 0.47}" text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${Math.round(h * 0.385)}" letter-spacing="10">PAID</text>
<text x="${w / 2}" y="${h * 0.68}" text-anchor="middle" direction="rtl" font-family="Noto Kufi Arabic" font-weight="700" font-size="${Math.round(h * 0.125)}">دراوە · مدفوع</text>
<text x="${w / 2}" y="${h * 0.86}" text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${Math.round(h * 0.09)}" letter-spacing="5">12 JUN 2026</text>
</g></svg>`;
const stamp = () => doc('en', 'ltr', `
.page{background:${C.cloud};padding:68px 72px 56px;display:flex;flex-direction:column}
.q{font-size:92px;font-weight:800;line-height:1;letter-spacing:-.035em}
.when{margin-top:14px;font-size:40px;font-weight:700;color:${C.muted}}
.sheet{position:relative;margin-top:auto;background:#fff;border:1px solid ${C.border};border-radius:10px;padding:30px 36px 22px;font-size:26px;box-shadow:0 2px 0 ${C.border}}
.sh{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:14px;border-bottom:2px solid ${C.deep};margin-bottom:6px}
.sh b{font-size:28px}
.r{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid ${C.line}}
.r span:first-child{color:${C.muted}}
.tot{display:flex;justify-content:space-between;align-items:baseline;padding-top:14px;font-weight:800;font-size:32px}
.tot .num{border-bottom:6px double ${C.deep};padding-bottom:4px}
.stamp{position:absolute;left:398px;top:96px;transform:rotate(-9deg);mix-blend-mode:multiply;opacity:.9}
.claim{margin-top:auto;font-size:40px;font-weight:800;line-height:1.15;letter-spacing:-.015em}
footer{margin-top:26px;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:${C.muted}}
footer .logo svg{height:54px}`,
`<div class="page"><div class="flap"></div>
<p class="q">“I’ll pay next week.”</p>
<p class="when">Said in March.</p>
<div class="sheet">
<div class="sh"><b>Karwan Omar · <span class="code">EBL → IST</span></b><span class="code">B-1042</span></div>
<div class="r"><span>Price</span><span class="num">$412.00</span></div>
<div class="r"><span>4 Apr · 219,000 IQD at 1,460</span><span class="num">−$150.00</span></div>
<div class="r"><span>9 May · cash</span><span class="num">−$100.00</span></div>
<div class="r"><span>12 Jun · 236,520 IQD at 1,460</span><span class="num">−$162.00</span></div>
<div class="tot"><span>Left to pay</span><span class="num">$0.00</span></div>
${stampSvg(360, 228)}
</div>
<p class="claim">Folio kept the count. Each reminder took one tap.</p>
<footer><span class="logo">${logo('horizontal-positive')}</span><span class="num">folioiraq.com</span></footer>
</div>`);

// ------------------------------------------------------------------ D1 · Sorani display, deep
const sorani = () => doc('ckb', 'rtl', `
.page{background:${C.deep};color:#fff;padding:64px 64px 56px;display:flex;flex-direction:column}
header{font-size:26px;color:${C.mint};direction:ltr;text-align:right}
.h{margin-top:30px;white-space:nowrap;font-weight:700;line-height:1.5;display:inline-block}
.rows{margin-top:10px;border-top:2px solid ${C.teal600}}
.r{display:flex;justify-content:space-between;align-items:baseline;padding:16px 0;border-bottom:1px solid ${C.teal800};font-size:36px}
.r .num{color:${C.apricot};font-weight:800;font-size:40px}
.sub{margin-top:auto;font-size:38px;line-height:1.75;color:${C.mint}}
footer{margin-top:30px;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:${C.mint}}
footer .logo svg{height:72px}`,
`<div class="page"><div class="flap"></div>
<header><span class="folio">F·04</span></header>
<div><span class="h" data-fit="1">کێ قەرزارتە؟</span></div>
<div class="rows">
<div class="r"><span>کاروان عومەر</span><span class="num">$412.00</span></div>
<div class="r"><span>شیلان ئەحمەد</span><span class="num">150,000 IQD</span></div>
<div class="r"><span>ئاسۆ کەریم</span><span class="num">$86.00</span></div>
</div>
<p class="sub">فۆلیۆ هەموو ئێوارەیەک پێت دەڵێت، بە دۆلار و دینار.</p>
<footer><span class="logo">${logo('sorani-first-reverse')}</span><span class="num">folioiraq.com</span></footer>
</div>`);

// ------------------------------------------------------------------ D2 · Arabic display on apricot
const arabic = () => doc('ar', 'rtl', `
.page{--flap:${C.deep};background:${C.apricot};padding:72px 72px 56px;display:flex;flex-direction:column}
header{font-size:26px;direction:ltr;text-align:right}
.h{margin-top:auto;font-size:104px;font-weight:700;line-height:1.55}
.card{margin-top:34px;background:#fff;border-radius:18px;padding:26px 32px;display:grid;gap:6px;font-size:32px}
.card .r{display:flex;justify-content:space-between;align-items:baseline}
.card .p{font-weight:800;color:${C.teal};font-size:44px}
footer{margin-top:auto;padding-top:34px;display:flex;justify-content:space-between;align-items:center;font-size:24px;font-weight:600}
footer .logo svg{height:72px}`,
`<div class="page"><div class="flap"></div>
<header><span class="folio">F·05</span></header>
<p class="h">اعرف الربح قبل أن يغادر الزبون.</p>
<div class="card">
<div class="r"><span>عمرة · 4 أشخاص</span><span class="num">$2,960.00</span></div>
<div class="r"><span>الكلفة</span><span class="num">$2,610.00</span></div>
<div class="r"><span>الربح</span><span class="num p">+$350.00</span></div>
</div>
<footer><span class="logo">${logo('arabic-first-black', C.deep)}</span><span class="num">folioiraq.com</span></footer>
</div>`);

const JOBS = [
  ['a1-giant-usd', giantUsd], ['a2-giant-iqd', giantIqd], ['b1-apricot', apricot],
  ['c1-stamp', stamp], ['d1-sorani', sorani], ['d2-arabic', arabic],
];

(async () => {
  const browser = await chromium.launch();
  for (const [name, fn] of JOBS) {
    const file = path.join(SRC, `${name}.html`);
    fs.writeFileSync(file, fn());
    const p = await browser.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 });
    await p.goto(pathToFileURL(file).href);
    await p.waitForSelector('body[data-ready]');
    await p.screenshot({ path: path.join(PNG, `${name}.png`) });
    await p.close();
    console.log('made', name);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
