// Builds the overview page (index.html) and the Sorani review sheet
// (review-ckb.md, review-ckb.txt) from copy.cjs. Run after render.cjs:
//
//   node brand-kit/campaign/page.cjs            (from agency-ledger/)
'use strict';
const fs = require('fs');
const path = require('path');
const { posts, stamp: STAMP } = require('./copy.cjs');
const { esc, fmt, LANGS, DIR, LANG_NAME } = require('./lib.cjs');

const HERE = __dirname;
const NATIVE = { en: 'English', ckb: 'کوردی', ar: 'عربي' };

// ---------------------------------------------------------------- review rows
const ckbValue = (p, field) => {
  if (field === 'stamp') return `${STAMP.ckb} · ${STAMP.ar}`;
  const v = p.ckb[field];
  return Array.isArray(v) ? v : v.replace(/\n/g, ' ');
};
const flat = (v, sep) => (Array.isArray(v) ? v.join(sep) : v);
// Sorani quoted inside English notes: keep the guillemets outside, isolate the words.
const quoted = (s) => esc(s).replace(/«([^»]*)»/g, '«<span lang="ckb" dir="rtl">$1</span>»');
const reviewRows = posts.flatMap((p, i) => p.review.map(([field, where, meaning, source, note], j) => ({
  id: `${i + 1}.${j + 1}`, post: p, where, ckb: ckbValue(p, field), meaning, source, note,
})));

// ---------------------------------------------------------------- review-ckb.md
const md = [
  '# Folio pilot posts · Sorani text for review',
  '',
  'Six social posts for Folio, the account book for travel agencies. This is every Sorani line',
  'on the posts and in their captions, with what each line should mean in English.',
  '',
  'Please check that each line sounds like Sorani an Erbil or Sulaymaniyah agency owner would',
  'write, not a translation. Mark anything that reads as stiff, rude or wrong, and suggest a',
  'better line. Names, bookings and amounts are made up. Figures stay in Western digits (0–9)',
  'on purpose.',
  '',
  '“Source” says where the line came from: the Folio app, the website, the brand platform, or',
  '“new” (written for these posts; please read these most closely).',
  '',
];
posts.forEach((p, i) => {
  md.push(`## ${p.n} · ${p.title} (${p.ground.toLowerCase()} post)`, '');
  md.push('| # | Where | Sorani | Meaning | Source | Notes |', '| --- | --- | --- | --- | --- | --- |');
  reviewRows.filter((r) => r.post === p).forEach((r) => {
    md.push(`| ${r.id} | ${r.where} | ${flat(r.ckb, '<br>').replace(/\|/g, '\\|')} | ${r.meaning} | ${r.source} | ${r.note || ''} |`);
  });
  md.push('');
});
fs.writeFileSync(path.join(HERE, 'review-ckb.md'), md.join('\n'));

// Plain text, for pasting into WhatsApp or an email to the reviewer.
const txt = ['Folio pilot posts · Sorani text for review', 'Each line: number, where it appears, the Sorani, then what it should mean.', ''];
posts.forEach((p) => {
  txt.push(`— ${p.n} · ${p.title} —`);
  reviewRows.filter((r) => r.post === p).forEach((r) => {
    txt.push(`${r.id} ${r.where}:`, flat(r.ckb, '\n'), `= ${r.meaning}${r.note ? `  (Note: ${r.note})` : ''}`, '');
  });
});
const reviewText = txt.join('\n').trim() + '\n';
fs.writeFileSync(path.join(HERE, 'review-ckb.txt'), reviewText);

// ---------------------------------------------------------------- index.html
const img = (p, lang, cls = '') => `<img${cls ? ` class="${cls}"` : ''} loading="lazy" width="1080" height="1350" src="png/${p.id}-${lang}.png" alt="${esc(`Post ${p.n}, ${LANG_NAME[lang]}: ${p.title}`)}">`;

const postBlock = (p) => `
<article class="post" id="${p.id}">
<header class="ph">
<p class="eyebrow"><b>${p.n}</b>${esc(p.ground)} · ${esc(p.pillar)}</p>
<h3>${esc(p.title)}</h3>
</header>
<div class="trio">
${LANGS.map((lang) => `<figure>
${img(p, lang)}
<figcaption>
<span class="lg">${LANG_NAME[lang]}</span>
<p class="cap" lang="${lang}" dir="${DIR[lang]}">${fmt(p[lang].caption)}</p>
<button type="button" class="copy" data-copy="${esc(p[lang].caption)}">Copy caption</button>
</figcaption>
</figure>`).join('\n')}
</div>
</article>`;

const reviewTable = posts.map((p, i) => `
<tbody>
<tr class="grp"><th colspan="5" scope="rowgroup"><span class="num">${p.n}</span> ${esc(p.title)}</th></tr>
${reviewRows.filter((r) => r.post === p).map((r) => `<tr>
<td class="num">${r.id}</td>
<td>${esc(r.where)}</td>
<td class="ck" lang="ckb" dir="rtl">${[].concat(r.ckb).map(fmt).join('<br>')}</td>
<td>${esc(r.meaning)}${r.note ? `<span class="note">${quoted(r.note)}</span>` : ''}</td>
<td class="src">${quoted(r.source)}</td>
</tr>`).join('\n')}
</tbody>`).join('');

const newCount = reviewRows.filter((r) => /^New/.test(r.source)).length;
const changedCount = reviewRows.filter((r) => /^Changed in review/.test(r.note || '')).length;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Folio pilot posts</title>
<meta name="claude:search" content="Six pilot social posts for Folio in the apricot-led campaign style, each in English, Sorani and Arabic at 1080 x 1350, with captions and a Sorani review sheet for a native writer.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&family=Noto+Kufi+Arabic:wght@400;500;700&display=swap">
<style>
/* VOICE a working page for the founders and one Sorani reviewer: plain, exact, ready to post
   IDEA the feed itself, then each post in its three languages with the caption to copy
   COLOUR white and cloud bands, deep ink, teal for actions; apricot only as the fold and in the posts
   TYPE Manrope for Latin and figures, Noto Kufi Arabic for Sorani and Arabic */
:root{color-scheme:light dark;
--bg:light-dark(#FFFFFF,#0E1715);--paper:light-dark(#F5F7F6,#15211F);--ink:light-dark(#0B2A27,#E6F0ED);--muted:light-dark(#4E6461,#9FB5AF);
--line:light-dark(#E6ECEA,#22322E);--border:light-dark(#D5DEDB,#2E413C);--action:light-dark(#0C5E57,#5CC7B1);--on-action:light-dark(#FFFFFF,#0B2A27);--tint:light-dark(#EEF7F5,#13302B);
--collect:light-dark(#A6532C,#F4A982);--collect-soft:light-dark(#FDECE3,#3A2317);
--apricot:#F0956A;--kufi:"Noto Kufi Arabic","Noto Sans Arabic",Tahoma,sans-serif;--sans:Manrope,"Helvetica Neue",Arial,sans-serif}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:500 16px/1.6 var(--sans);overflow-x:clip;-webkit-font-smoothing:antialiased}
:lang(ckb),:lang(ar){font-family:var(--kufi);font-weight:400;line-height:1.9}
h1,h2,h3{margin:0;line-height:1.1;letter-spacing:-.02em;text-wrap:balance}
h1{font-size:clamp(36px,6vw,64px);font-weight:800;letter-spacing:-.035em}
h2{font-size:clamp(26px,3.4vw,38px);font-weight:800;margin-bottom:14px}
h3{font-size:clamp(22px,2.4vw,28px);font-weight:800}
p{margin:0 0 12px;max-width:68ch}
a{color:var(--action)}
img{max-width:100%;height:auto;display:block}
.band{padding:clamp(36px,5vw,72px) max(5vw,16px)}
.paper{background:var(--paper)}
.wrap{max-width:1240px;margin:0 auto}
.num{font-family:var(--sans);font-variant-numeric:tabular-nums lining-nums;white-space:nowrap;direction:ltr;unicode-bidi:isolate}
.code{font:700 .92em var(--sans);letter-spacing:.05em;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.lead{font-size:clamp(17px,1.6vw,20px);line-height:1.5;max-width:62ch}
.eyebrow{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:10px}
.eyebrow b{color:var(--action);margin-inline-end:10px}

.cover{position:relative;background:var(--paper);clip-path:polygon(0 0,calc(100% - 72px) 0,100% 72px,100% 100%,0 100%)}
.cover::after{content:"";position:absolute;top:0;right:0;width:72px;height:72px;background:var(--apricot);clip-path:polygon(0 0,100% 100%,0 100%)}
.cover .lead{margin-top:18px}
.facts{margin-top:28px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;max-width:1040px}
.facts div{background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:14px 16px}
.facts b{display:block;font-size:15px}
.facts span{font-size:14px;color:var(--muted)}

.seg{display:inline-flex;border:1px solid var(--border);border-radius:999px;padding:3px;gap:2px;margin:6px 0 18px;background:var(--bg)}
.seg button{border:0;background:transparent;color:var(--ink);font:700 14px var(--sans);padding:8px 16px;border-radius:999px;cursor:pointer}
.seg button[lang]{font-family:var(--kufi);font-weight:500}
.seg button[aria-pressed=true]{background:var(--action);color:var(--on-action)}
.feed{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;max-width:760px}
.feed figure{margin:0;position:relative}
.feed img{width:100%;aspect-ratio:4/5;background:var(--line)}
.order{margin-top:16px;font-size:15px;color:var(--muted);max-width:760px}

.post{padding-top:40px;margin-top:40px;border-top:1px solid var(--border)}
.post:first-of-type{border-top:0;margin-top:8px;padding-top:0}
.ph{margin-bottom:18px}
.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(14px,2vw,28px)}
.trio figure{margin:0;display:flex;flex-direction:column}
.trio img{width:100%;aspect-ratio:4/5;border-radius:6px;box-shadow:0 0 0 1px var(--border);background:var(--line);cursor:zoom-in}
.trio figcaption{display:flex;flex-direction:column;gap:8px;margin-top:12px;flex:1}
.lg{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.cap{margin:0;font-size:15px;line-height:1.6}
.cap:lang(ckb),.cap:lang(ar){font-size:15.5px;line-height:1.95}
.copy{align-self:flex-start;margin-top:auto;border:1px solid var(--border);background:var(--bg);color:var(--action);font:700 13px var(--sans);padding:6px 12px;border-radius:999px;cursor:pointer}
.copy:hover{border-color:var(--action)}
.copy.done{background:var(--tint)}

.rv-head{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:flex-end;justify-content:space-between;margin-bottom:8px}
.rv-act{display:flex;align-items:center;gap:14px;font-size:14px;font-weight:700}
.rv-head .copy{margin-top:0;align-self:auto;font-size:14px;padding:8px 16px;background:var(--action);color:var(--on-action);border-color:var(--action)}
.tblwrap{overflow-x:auto;margin-top:16px;border:1px solid var(--border);border-radius:10px;background:var(--bg)}
table{width:100%;border-collapse:collapse;font-size:15px;min-width:760px}
th,td{text-align:start;padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:top}
thead th{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);border-bottom:2px solid var(--ink);background:var(--paper)}
tr.grp th{background:var(--tint);font-size:15px;font-weight:800}
tr.grp .num{color:var(--action);margin-inline-end:8px}
td.num{color:var(--muted);width:48px}
td.ck{font-size:19px;line-height:1.9;color:var(--ink);width:34%;text-align:right}
td.src{color:var(--muted);font-size:14px;width:16%}
.note{display:block;margin-top:6px;font-size:14px;color:var(--collect)}
.pill{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.04em;padding:2px 9px;border-radius:999px;background:var(--collect-soft);color:var(--collect);vertical-align:2px;margin-inline-end:6px}

.notes{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:16px;margin-top:20px;padding:0;list-style:none}
.notes li{background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:16px 18px}
.notes b{display:block;margin-bottom:4px}
.notes span{font-size:15px;color:var(--muted)}
footer.foot{font-size:14px;color:var(--muted)}
footer.foot code{font-size:13px;background:var(--paper);padding:1px 6px;border-radius:4px}

dialog{padding:0;border:0;background:transparent;max-width:min(92vw,620px)}
dialog::backdrop{background:rgb(11 42 39 / .82)}
dialog img{width:100%;height:auto;border-radius:6px}
dialog button{position:absolute;top:8px;right:8px;border:0;border-radius:999px;background:#fff;color:#0B2A27;font:700 14px var(--sans);padding:6px 12px;cursor:pointer}

@media (max-width:860px){
  .trio{grid-template-columns:1fr;max-width:460px}
  .cover{clip-path:polygon(0 0,calc(100% - 44px) 0,100% 44px,100% 100%,0 100%)}
  .cover::after{width:44px;height:44px}
  .cover .eyebrow{padding-inline-end:40px}
}
</style>
</head>
<body>

<header class="band cover">
<div class="wrap">
<p class="eyebrow"><b>Pilot</b>Campaign style · social</p>
<h1>Six pilot posts, three languages.</h1>
<p class="lead">The campaign style, led by apricot: three apricot posts, never two in a row. Each post comes in English, Sorani and Arabic, with its caption in the same language, ready to copy.</p>
<div class="facts">
<div><b>Format</b><span>1080 × 1350 (4:5), the standard portrait size for Instagram and Facebook feeds.</span></div>
<div><b>Order</b><span>Post them 01 to 06. The calm and loud posts alternate, so the apricot keeps its punch.</span></div>
<div><b>Sorani review</b><span>First review done: ${changedCount} of the <a href="#review">${reviewRows.length} Sorani lines</a> changed and applied to the posts. The Arabic still needs a check.</span></div>
</div>
</div>
</header>

<section class="band">
<div class="wrap">
<p class="eyebrow"><b>01</b>The feed</p>
<h2>How the six sit together</h2>
<div class="seg" role="group" aria-label="Feed language">
${LANGS.map((l, i) => `<button type="button" data-lang="${l}" aria-pressed="${i === 0}"${l === 'en' ? '' : ` lang="${l}"`}>${NATIVE[l]}</button>`).join('')}
</div>
<div class="feed" id="feed">
${posts.map((p) => `<figure>${img(p, 'en')}</figure>`).join('\n')}
</div>
<p class="order">Apricot, white, apricot, cloud, deep green, apricot. Each post leads with one figure or one question an agency owner recognises from their own day.</p>
</div>
</section>

<section class="band paper">
<div class="wrap">
<p class="eyebrow"><b>02</b>The posts</p>
<h2>Each post, with its captions</h2>
<p class="lead">Tap a post to see it full size. Figures use Western digits in all three languages, and dollars and dinars are never added together.</p>
${posts.map(postBlock).join('\n')}
</div>
</section>

<section class="band" id="review">
<div class="wrap">
<p class="eyebrow"><b>03</b>Sorani review</p>
<div class="rv-head">
<div>
<h2>Every Sorani line, for a native writer</h2>
<p class="lead">The Sorani on the posts and in the captions, with what each line should mean. <span class="pill">New</span>lines were written for these posts and need the closest read; the rest come from the app, the website or the brand platform. Lines changed in the first review are applied to the posts and say so in their notes.</p>
</div>
<span class="rv-act"><button type="button" class="copy" id="copy-review">Copy all for the reviewer</button><a href="review-ckb.txt">Plain text</a></span>
</div>
<div class="tblwrap">
<table>
<thead><tr><th scope="col">#</th><th scope="col">Where</th><th scope="col">Sorani</th><th scope="col">Meaning and notes</th><th scope="col">Source</th></tr></thead>
${reviewTable}
</table>
</div>
<p style="margin-top:14px" class="lead">The Arabic lines need the same check by an Iraqi Arabic writer before those posts go out.</p>
</div>
</section>

<section class="band paper">
<div class="wrap">
<p class="eyebrow"><b>04</b>Posting notes</p>
<h2>Running the pilot</h2>
<ul class="notes">
<li><b>Two a week, three weeks</b><span>Post 06, the offer, goes last. Pin it to the top of the profile once it is up.</span></li>
<li><b>Language</b><span>Post the Sorani version on Kurdish-language pages and the Arabic one on Arabic pages. Use English for LinkedIn and partners.</span></li>
<li><b>Watch</b><span>Saves, shares and WhatsApp messages, not likes. A WhatsApp message is the start of a demo.</span></li>
<li><b>Keep</b><span>The apricot posts stay for marketing. The app, invoices and statements do not change.</span></li>
</ul>
</div>
</section>

<footer class="band foot">
<div class="wrap">
<p>Posts are rendered from HTML with the brand fonts. All wording lives in <code>brand-kit/campaign/copy.cjs</code>; rebuild with <code>node brand-kit/campaign/render.cjs</code> and <code>node brand-kit/campaign/page.cjs</code> from <code>agency-ledger</code>. Names, bookings and amounts are made up for illustration.</p>
</div>
</footer>

<dialog id="zoom"><button type="button" aria-label="Close">Close</button><img alt=""></dialog>
<script type="application/json" id="review-text">${JSON.stringify(reviewText).replace(/</g, '\\u003c')}</script>
<script>
const ids=${JSON.stringify(posts.map((p) => [p.id, p.n, p.title]))};
const names={en:'English',ckb:'Sorani',ar:'Arabic'};
document.querySelectorAll('.seg button').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed',x===b));
  const l=b.dataset.lang;
  document.querySelectorAll('#feed img').forEach((im,i)=>{im.src='png/'+ids[i][0]+'-'+l+'.png';im.alt='Post '+ids[i][1]+', '+names[l]+': '+ids[i][2]});
}));
async function copyText(t,btn){
  try{await navigator.clipboard.writeText(t)}catch(e){
    const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy')}catch(_){}
    ta.remove();
  }
  const old=btn.textContent;btn.textContent='Copied';btn.classList.add('done');setTimeout(()=>{btn.textContent=old;btn.classList.remove('done')},1600);
}
document.addEventListener('click',e=>{
  const c=e.target.closest('button.copy');
  if(c){copyText(c.id==='copy-review'?JSON.parse(document.getElementById('review-text').textContent):c.dataset.copy,c);return}
  const dlg=document.getElementById('zoom'),big=dlg.querySelector('img');
  const im=e.target.closest('.trio img, .feed img');
  if(im){big.src=im.currentSrc||im.src;big.alt=im.alt;dlg.showModal();return}
  if(dlg.open&&(e.target===dlg||e.target.closest('dialog button')))dlg.close();
});
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(HERE, 'index.html'), html);
console.log(`page: ${posts.length} posts, ${reviewRows.length} Sorani lines (${newCount} new, ${changedCount} changed in review)`);
