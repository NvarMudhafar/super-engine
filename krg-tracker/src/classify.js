import { normalize, compileTerms, findTerms } from './text.js';
import * as L from './lexicon.js';

const KURD = compileTerms(L.KURD);
const FED = compileTerms(L.FED);
const TOPIC = compileTerms(L.TOPIC);
const STRONG = compileTerms(L.STRONG);
const BREAKING = compileTerms(L.BREAKING);
const SPORTS = compileTerms(L.SPORTS);
const DISPUTE = compileTerms(L.DISPUTE);
const NOISE = compileTerms(L.NOISE);
const IRAQ = compileTerms(L.IRAQ);
const DISPUTE_FEDERAL = compileTerms(L.DISPUTE_FEDERAL);
const CONC = compileTerms(L.CONCILIATORY);
const HARD = compileTerms(L.HARDLINE);
const ACTORS = L.ACTORS.map((a) => ({ id: a.id, terms: compileTerms(a.aliases) }));
const M_CTX = compileTerms(L.MEETING_CONTEXT);
const M_SCHED = compileTerms(L.MEETING_SCHEDULE);
const M_TIMING = compileTerms(L.MEETING_TIMING);
const SCHED_CTX = compileTerms(L.SCHEDULE_CONTEXT);
const M_ARR = compileTerms(L.MEETING_ARRIVAL);
const M_ARRIVING = compileTerms(L.MEETING_ARRIVING);
const M_START = compileTerms(L.MEETING_STARTED);
const M_END = compileTerms(L.MEETING_ENDED);
const M_POST = compileTerms(L.MEETING_POSTPONED);
const M_PRE = compileTerms(L.PRE_DIALOGUE);

const asciiDigits = (s) => s
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

const TIME_PATTERNS = [
  /\b\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)(?![a-z])/i,
  /(?:الساعة|الساعه)\s+(?:\d{1,2}(?:[:.]\d{2})?|(?:الأولى|الاولى|الواحدة|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة|الحادية)(?:\s+(?:عشرة|عشر))?)(?:\s+(?:والنصف|والربع|إلا ربعا|الا ربعا))?(?:\s+(?:من\s+)?(?:بعد\s+)?(?:صباحاً|صباحا|ظهراً|ظهرا|عصراً|عصرا|مساءً|مساء|صباح|ظهر|الظهر))?/,
  /کاتژمێر\s*\d{1,2}(?:[:.]\d{2})?(?:\s*(?:ی\s*)?(?:بەیانی|نیوەڕۆ|دوانیوەڕۆ|ئێوارە))?/,
  /\bsaet(?:a)?\s*\d{1,2}(?:[:.]\d{2})?/i,
  /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/,
  /\b(?:noon|midday)\b/i,
];

const TIME_PATTERNS_G = TIME_PATTERNS.map((r) => new RegExp(r.source, r.flags.includes('g') ? r.flags : `${r.flags}g`));

/** A clock time anywhere in the text that scheduling wording immediately precedes. */
function scheduledTimeIn(text) {
  const t = asciiDigits(String(text || ''));
  for (const re of TIME_PATTERNS_G) {
    re.lastIndex = 0;
    for (const m of t.matchAll(re)) {
      const before = normalize(t.slice(Math.max(0, m.index - 60), m.index));
      if (findTerms(SCHED_CTX, before).length) return m[0].trim().slice(0, 48);
    }
  }
  return null;
}

/** Pull a clock time ("11 am", "الساعة الحادية عشرة", "کاتژمێر 11") out of a text, if any. */
export function extractTime(text) {
  const t = asciiDigits(String(text || ''));
  for (const re of TIME_PATTERNS) {
    const m = t.match(re);
    if (m) return m[0].trim().slice(0, 48);
  }
  return null;
}

// English for time-of-day phrases that stand in for a clock time.
const TIMING_EN = Object.fromEntries([
  ['noon', 'midday'], ['midday', 'midday'], ['this morning', 'this morning'], ['this afternoon', 'this afternoon'],
  ['this evening', 'this evening'], ['later today', 'later today'], ['within hours', 'within hours'],
  ['ظهرا', 'midday'], ['ظهراً', 'midday'], ['ظهر اليوم', 'midday'], ['صباح اليوم', 'this morning'],
  ['مساء اليوم', 'this evening'], ['عصر اليوم', 'this afternoon'], ['بعد ساعات', 'within hours'],
  ['نیوەڕۆ', 'midday'], ['ئەمڕۆ بەیانی', 'this morning'], ['دوای چەند کاتژمێرێک', 'within hours'],
  ['nîvro', 'midday'], ['îro sibê', 'this morning'],
].map(([k, v]) => [normalize(k).trim(), v]));

// Spelled-out Arabic hour words (longest first so "الثانية عشرة" beats "الثانية").
const AR_HOURS = [
  ['الحادية عشرة', 11], ['الحادية عشر', 11], ['الثانية عشرة', 12], ['الثانية عشر', 12], ['الأولى', 1], ['الاولى', 1],
  ['الواحدة', 1], ['الثانية', 2], ['الثالثة', 3], ['الرابعة', 4], ['الخامسة', 5], ['السادسة', 6], ['السابعة', 7],
  ['الثامنة', 8], ['التاسعة', 9], ['العاشرة', 10],
];

/** "الساعة الحادية عشرة صباحاً" → "11 a.m.", "کاتژمێر 2ی دوانیوەڕۆ" → "2 p.m.", "11:30" → "11:30". */
export function timeToEnglish(t) {
  if (!t) return null;
  const s = asciiDigits(t);
  if (/^[\x00-\x7F]*$/.test(s)) return s.replace(/\s+/g, ' ').trim(); // already English/digits
  let h = null;
  let m = 0;
  const d = s.match(/(\d{1,2})(?:[:.](\d{2}))?/);
  if (d) { h = Number(d[1]); m = d[2] ? Number(d[2]) : 0; } else {
    for (const [w, n] of AR_HOURS) if (s.includes(w)) { h = n; break; }
  }
  if (h == null) return null;
  if (/والنصف/.test(s)) m = 30;
  else if (/والربع/.test(s)) m = 15;
  else if (/(?:إلا|الا) ربعا/.test(s)) { h -= 1; m = 45; }
  let period = '';
  if (/صباح|بەیانی/.test(s)) period = 'a.m.';
  else if (/بعد\s+(?:ال)?ظهر|دوانیوەڕۆ|عصر|مساء|ئێوارە/.test(s)) period = 'p.m.';
  else if (/ظهر|نیوەڕۆ/.test(s)) period = h === 12 ? 'noon' : 'p.m.';
  const hm = m ? `${h}:${String(m).padStart(2, '0')}` : `${h}`;
  return period === 'noon' && !m ? '12 noon' : `${hm}${period ? ` ${period}` : m ? '' : ':00'}`.trim();
}

/**
 * Meeting status, judged on the HEADLINE (the headline must be about the Baghdad
 * dialogue; side meetings such as KDP–PUK in Slemani don't count):
 * postponed > ended > schedule (a clock time or a time-of-day phrase) > started > arrival.
 * A clock time in the summary counts only when the summary also uses a scheduling verb.
 */
function meetingStatus(relevant, title, summary) {
  const titleN = normalize(title);
  if (!relevant || !findTerms(M_CTX, titleN).length) return { meeting: null, meetingTime: null };
  // A clock time in the headline, or one in the summary right after scheduling wording.
  let time = extractTime(title);
  if (!time) time = scheduledTimeIn(summary);
  let meeting = null;
  const pre = findTerms(M_PRE, titleN).length > 0; // about the run-up, not the dialogue itself
  if (!pre && findTerms(M_POST, titleN).length) meeting = 'postponed';
  else if (!pre && findTerms(M_END, titleN).length) meeting = 'ended';
  // An arrival verb wins over a clock time: "Barzani arrives in Baghdad at 2" is an
  // arrival time, not the meeting's start time.
  else if (findTerms(M_ARR, titleN).length) meeting = 'arrival';
  else if (findTerms(M_ARRIVING, titleN).length) meeting = 'arriving';
  else if (time || findTerms(M_TIMING, titleN).length) meeting = 'schedule';
  else if (!pre && findTerms(M_START, titleN).length) meeting = 'started';
  // No clock time but a time-of-day phrase ("مساء اليوم" = this evening): report that phrase.
  if (meeting === 'schedule' && !time) {
    const hit = findTerms(M_TIMING, titleN).sort((a, b) => a.index - b.index)[0];
    if (hit) return { meeting, meetingTime: hit.term, meetingTimeEn: TIMING_EN[normalize(hit.term).trim()] || hit.term };
  }
  return { meeting, meetingTime: meeting ? time : null, meetingTimeEn: meeting ? timeToEnglish(time) : null };
}

export const ACTOR_INFO = L.ACTORS.map(({ id, name, full }) => ({ id, name, full }));

function earliest(hits) {
  let min = Infinity;
  for (const h of hits) if (h.index < min) min = h.index;
  return min;
}

/**
 * Classify a news item.
 * relevant  – about the Baghdad–Erbil dispute / national dialogue
 * breaking  – relevant AND contains an escalation/outcome trigger word (or an urgent emoji)
 * actors    – stakeholders mentioned anywhere in title + summary
 * toneActor – the stakeholder named first in the headline (usually the grammatical subject)
 * tone      – +1 conciliatory, -1 hardline, 0 neutral/mixed (headline wording only)
 */
export function classify({ title = '', summary = '' }) {
  const cleanTitle = title.replace(L.OUTLET_NAMES, ' ');
  const cleanSummary = summary.replace(L.OUTLET_NAMES, ' ');
  const titleN = normalize(cleanTitle);
  const allN = normalize(`${cleanTitle} \n ${cleanSummary}`);

  const strong = findTerms(STRONG, allN);
  const kurd = findTerms(KURD, allN);
  const fed = findTerms(FED, allN);
  const topic = findTerms(TOPIC, allN);
  // The headline itself must touch the subject; long Telegram posts otherwise
  // pick up incidental keywords in their body text.
  const titleOnTopic = [STRONG, KURD, FED, TOPIC].some((list) => findTerms(list, titleN).length > 0);
  const sports = findTerms(SPORTS, titleN).length > 0;
  const relevant = !sports && titleOnTopic && (strong.length > 0 || (kurd.length > 0 && (fed.length > 0 || topic.length > 0)));

  // Breaking is judged on the headline only (summaries mention too much).
  const brk = findTerms(BREAKING, titleN);
  const emoji = L.BREAKING_EMOJI.test(title.slice(0, 12));
  const breaking = relevant && (brk.length > 0 || emoji);

  const actors = [];
  let toneActor = null;
  let toneActorIdx = Infinity;
  for (const a of ACTORS) {
    if (findTerms(a.terms, allN).length) actors.push(a.id);
    const idx = earliest(findTerms(a.terms, titleN));
    if (idx < toneActorIdx) { toneActorIdx = idx; toneActor = a.id; }
  }

  const conc = findTerms(CONC, titleN).length;
  const hard = findTerms(HARD, titleN).length;
  const tone = conc > hard ? 1 : hard > conc ? -1 : 0;

  const matched = [...new Set([...strong, ...brk, ...fed, ...topic].map((h) => h.term))].slice(0, 6);
  const { meeting, meetingTime, meetingTimeEn } = meetingStatus(relevant, cleanTitle, cleanSummary);

  // core = about the dialogue / the disputed files; only core items go to the phone.
  const noise = findTerms(NOISE, titleN).length > 0;
  const core = relevant && !noise && (
    !!meeting
    || findTerms(STRONG, titleN).length > 0
    || (findTerms(DISPUTE_FEDERAL, titleN).length > 0 && (kurd.length > 0 || fed.length > 0))
    || (findTerms(DISPUTE, titleN).length > 0 && kurd.length > 0 && (fed.length > 0 || findTerms(IRAQ, allN).length > 0))
  );

  return { relevant, core, breaking, actors, toneActor, tone, matched, titleN, meeting, meetingTime, meetingTimeEn };
}
