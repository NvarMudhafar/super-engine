import { normalize, compileTerms, findTerms } from './text.js';
import * as L from './lexicon.js';

const KURD = compileTerms(L.KURD);
const FED = compileTerms(L.FED);
const TOPIC = compileTerms(L.TOPIC);
const STRONG = compileTerms(L.STRONG);
const BREAKING = compileTerms(L.BREAKING);
const CONC = compileTerms(L.CONCILIATORY);
const HARD = compileTerms(L.HARDLINE);
const ACTORS = L.ACTORS.map((a) => ({ id: a.id, terms: compileTerms(a.aliases) }));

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
  const relevant = titleOnTopic && (strong.length > 0 || (kurd.length > 0 && (fed.length > 0 || topic.length > 0)));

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

  return { relevant, breaking, actors, toneActor, tone, matched, titleN };
}
