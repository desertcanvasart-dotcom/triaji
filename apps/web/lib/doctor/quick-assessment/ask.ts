import { canBePregnant, type Answers, type Symptom } from './input';
import { QUESTIONS, TOPICS, type Question, type QuestionKey } from './questions';
import { affirmed, signsOf } from './safety';

export interface About {
  sex: 'male' | 'female' | null;
  ageMonths: number | null;
  pregnant: boolean | null;
}

const applies = (q: Question, who: About) =>
  q.only === undefined ||
  (q.only === 'under2' && who.ageMonths !== null && who.ageMonths < 24) ||
  (q.only === 'may_be_pregnant' && who.pregnant !== true && canBePregnant(who.sex, who.ageMonths));

/** The questions under each symptom, in list order. Each question is asked once. */
export function questionsFor(symptoms: Symptom[], who: About): QuestionKey[][] {
  const known = signsOf(symptoms);
  const asked = new Set<QuestionKey>();
  return symptoms.map((s) => {
    const signs = signsOf([s]);
    const words = affirmed(s.name);
    const mine: QuestionKey[] = [];
    for (const topic of TOPICS) {
      if (!topic.sign?.some((x) => signs.has(x)) && !topic.words?.test(words)) continue;
      for (const key of topic.ask) {
        const q: Question = QUESTIONS[key];
        if (asked.has(key) || !applies(q, who) || (q.codes?.[0] && known.has(q.codes[0]))) continue;
        asked.add(key);
        mine.push(key);
      }
    }
    return mine;
  });
}

/** Only answers to questions still being asked count: removing a symptom drops its answers. */
export function currentAnswers(given: Record<string, unknown>, symptoms: Symptom[], who: About): Answers {
  const out: Answers = {};
  for (const key of questionsFor(symptoms, who).flat()) {
    const a = Object.hasOwn(given, key) ? given[key] : undefined;
    if (typeof a === 'boolean') out[key] = a;
  }
  return out;
}
