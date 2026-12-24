// Quick assessment: the fixed safety checks, and the route with the AI and sign-in replaced.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMERGENCY_RULES } from '@triaji/rules-engine';
import { readyChoices } from '@/lib/doctor/choices/lists';
import { canBePregnant, toNumber, vitalsProblem, type Patient, type Severity } from '@/lib/doctor/quick-assessment/input';
import { addGroup } from '@/components/doctor/SymptomList';
import { currentAnswers, questionsFor } from '@/lib/doctor/quick-assessment/ask';
import { GROUPS, QUESTION_KEYS, QUESTIONS, TOPICS, type Question } from '@/lib/doctor/quick-assessment/questions';
import { floorOf, higher, RULE_NAMES, safetyFindings, signsOf } from '@/lib/doctor/quick-assessment/safety';
import { conditionValue, dictatedSymptoms, INTAKE_ITEMS, INTAKE_PRESETS, itemLabel, presetFor, withImpliedConditions } from '@/lib/doctor/quick-assessment/specialty';

const sym = (name: string, severity: Severity = '', since = '') => ({ name, since, severity });
const patient = (p: Partial<Patient> = {}): Patient => ({
  sex: 'male', ageMonths: 45 * 12, smoker: false, pregnant: false, conditions: [], allergies: [], medicines: [], symptoms: [sym('كحة')], answers: {}, vitals: {}, ...p,
});
const level = (p: Partial<Patient>) => floorOf(safetyFindings(patient(p)));
const said = (p: Partial<Patient>) => safetyFindings(patient(p)).map((f) => f.en);

describe('numbers', () => {
  it('reads Arabic digits and decimals, and nothing else', () => {
    expect([toNumber('٣٨٫٥'), toNumber('38,5'), toNumber(' 120 '), toNumber('0')]).toEqual([38.5, 38.5, 120, 0]);
    expect([toNumber('120/80'), toNumber('-5'), toNumber('abc'), toNumber('1.2.3')]).toEqual([null, null, null, null]);
  });
  it('refuses impossible or half-entered readings', () => {
    expect(vitalsProblem({}, 'ar')).toBeNull();
    expect(vitalsProblem({ systolic: 120, diastolic: 80, temperature: 37, pain: 0 }, 'en')).toBeNull();
    expect(vitalsProblem({ temperature: 98.6 }, 'en')).toContain('Temperature');
    expect(vitalsProblem({ systolic: 120 }, 'en')).toContain('both');
    expect(vitalsProblem({ systolic: 80, diastolic: 120 }, 'en')).toContain('higher');
    expect(vitalsProblem({ pulse: NaN }, 'en')).toContain('Pulse');
  });
  it('asks about pregnancy only where it can apply', () => {
    expect([canBePregnant('female', 30 * 12), canBePregnant('male', 30 * 12), canBePregnant('female', 8 * 12), canBePregnant('female', 70 * 12), canBePregnant('female', null)]).toEqual([true, false, false, false, false]);
  });
});

describe('symptoms', () => {
  it('names every emergency rule in both languages', () => {
    for (const r of EMERGENCY_RULES) expect(RULE_NAMES[r.name], r.name).toBeTruthy();
  });
  it('reads every ready symptom the same in Arabic and English', () => {
    for (const c of readyChoices('complaint')) expect([...signsOf([sym(c.ar)])].sort(), c.ar).toEqual([...signsOf([sym(c.en)])].sort());
  });
  it('rates each ready symptom on its own as expected', () => {
    const at = (l: string) => readyChoices('complaint').filter((c) => level({ symptoms: [sym(c.ar)] }) === l).map((c) => c.en).sort();
    expect(at('emergency')).toEqual(['Confusion', 'Convulsions', 'Fainting', 'Swelling of the lips or tongue', 'Vomiting blood']);
    expect(at('urgent')).toEqual(['Black or bloody stool', 'Chest pain', 'Coughing blood', 'Shortness of breath']);
  });
  it.each([
    ['ألم في الصدر + ضيق نفس', [sym('ألم في الصدر'), sym('ضيق نفس')]],
    ['spoken words', [sym('صدري بيوجعني'), sym('مش قادر أتنفس')]],
    ['stroke, two signs', [sym('اعوجاج بالوجه'), sym('صعوبة في الكلام')]],
    ['stroke, one recent sign', [sym('ضعف في ناحية من الجسم', '', 'من ساعات قليلة')]],
    ['meningitis', [sym('ارتفاع في الحرارة'), sym('تيبس بالرقبة')]],
    ['sudden severe headache', [sym('صداع', 'severe', 'فجأة')]],
    ['severe bleeding', [sym('نزيف', 'severe')]],
    ['no pulse', [sym('مفيش نبض')]],
    ['self harm', [sym('أفكار انتحار')]],
  ])('emergency: %s', (_n, symptoms) => expect(level({ symptoms })).toBe('emergency'));
  it('does not raise an alarm for a denial or a look-alike', () => {
    for (const n of ['مفيش سخونية', 'صداع بدون تشنجات', 'no chest pain', 'headache without fever', 'تشنج عضلي', 'تشنجات في المعدة', 'hay fever', 'متابعة ضغط', 'حساسية صدر']) {
      expect(level({ symptoms: [sym(n)] }), n).toBe('routine');
    }
    expect(level({ symptoms: [sym('صداع')] })).toBe('routine');
  });
});

describe('readings', () => {
  it.each<[string, Partial<Patient>, string]>([
    ['normal', { vitals: { systolic: 120, diastolic: 80, pulse: 75, temperature: 37, oxygen: 98, sugar: 100, pain: 3 } }, 'routine'],
    ['oxygen 91', { vitals: { oxygen: 91 } }, 'emergency'],
    ['oxygen 93', { vitals: { oxygen: 93 } }, 'urgent'],
    ['oxygen 94', { vitals: { oxygen: 94 } }, 'routine'],
    ['BP 90', { vitals: { systolic: 90, diastolic: 60 } }, 'emergency'],
    ['BP 100', { vitals: { systolic: 100, diastolic: 60 } }, 'urgent'],
    ['BP 180 alone', { vitals: { systolic: 180, diastolic: 100 } }, 'urgent'],
    ['BP 180 with blurred vision', { symptoms: [sym('زغللة بالنظر')], vitals: { systolic: 180, diastolic: 100 } }, 'emergency'],
    ['BP 145 not pregnant', { sex: 'female', vitals: { systolic: 145, diastolic: 92 } }, 'routine'],
    ['BP 145 pregnant', { sex: 'female', pregnant: true, vitals: { systolic: 145, diastolic: 92 } }, 'urgent'],
    ['BP 160 pregnant', { sex: 'female', pregnant: true, vitals: { systolic: 160, diastolic: 100 } }, 'emergency'],
    ['bleeding, pregnant', { sex: 'female', pregnant: true, symptoms: [sym('نزيف')] }, 'emergency'],
    ['pulse 40', { vitals: { pulse: 40 } }, 'emergency'],
    ['pulse 111', { vitals: { pulse: 111 } }, 'urgent'],
    ['pulse 131', { vitals: { pulse: 131 } }, 'emergency'],
    ['baby pulse 140 is normal', { ageMonths: 6, vitals: { pulse: 140 } }, 'routine'],
    ['child BP 85 is normal at 3', { ageMonths: 36, vitals: { systolic: 85, diastolic: 50 } }, 'routine'],
    ['child BP 70 is low at 3', { ageMonths: 36, vitals: { systolic: 70, diastolic: 40 } }, 'emergency'],
    ['38 at 2 months', { ageMonths: 2, vitals: { temperature: 38 } }, 'emergency'],
    ['38 in a newborn', { ageMonths: 0, vitals: { temperature: 38 } }, 'emergency'],
    ['38.6 at 1 year', { ageMonths: 12, vitals: { temperature: 38.6 } }, 'urgent'],
    ['38.6 in an adult', { vitals: { temperature: 38.6 } }, 'routine'],
    ['38 with cancer', { conditions: ['cancer'], vitals: { temperature: 38 } }, 'emergency'],
    ['sugar 53', { vitals: { sugar: 53 } }, 'emergency'],
    ['sugar 69', { vitals: { sugar: 69 } }, 'urgent'],
    ['sugar 260 with vomiting', { symptoms: [sym('قيء')], vitals: { sugar: 260 } }, 'emergency'],
    ['sugar 260 alone', { vitals: { sugar: 260 } }, 'routine'],
    ['pain 8', { vitals: { pain: 8 } }, 'urgent'],
  ])('%s', (_n, p, expected) => expect(level(p)).toBe(expected));
  it('says each thing once, worst first', () => {
    const list = safetyFindings(patient({ ageMonths: 2, symptoms: [sym('سخونية')], vitals: { temperature: 38.5, pain: 9 } }));
    expect(new Set(list.map((f) => f.en)).size).toBe(list.length);
    expect(list.map((f) => f.level)).toEqual([...list.map((f) => f.level)].sort());
    expect(said({ symptoms: [sym('ألم بالصدر'), sym('ضيق في التنفس')] })).toEqual(['Chest pain with shortness of breath']);
  });
  it('higher never lowers', () => expect([higher('routine', 'urgent'), higher('emergency', 'urgent')]).toEqual(['urgent', 'emergency']));
});

const adult = { sex: 'male' as const, ageMonths: 45 * 12, pregnant: null };
const ask = (symptoms: Patient['symptoms'], who: Parameters<typeof questionsFor>[1] = adult) => questionsFor(symptoms, who);

describe('follow-up questions', () => {
  it('asks the same in Arabic and English, five or six at most', () => {
    for (const c of readyChoices('complaint')) {
      const ar = ask([sym(c.ar)]);
      expect(ar, c.en).toEqual(ask([sym(c.en)]));
      expect(ar[0]!.length, c.en).toBeLessThanOrEqual(6);
    }
  });
  it('uses every question somewhere', () => {
    expect([...new Set(TOPICS.flatMap((t) => t.ask))].sort()).toEqual([...QUESTION_KEYS].sort());
  });
  it('never asks twice, nor what is already on the list', () => {
    const all = ask([sym('ألم بالصدر'), sym('ضيق في التنفس'), sym('كحة')]).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all).not.toContain('breathless');
    expect(all).not.toContain('chest_pain');
  });
  it('asks only what fits the patient', () => {
    expect(ask([sym('ارتفاع في الحرارة')]).flat()).not.toContain('not_feeding');
    expect(ask([sym('ارتفاع في الحرارة')], { sex: 'male', ageMonths: 8, pregnant: null }).flat()).toContain('not_feeding');
    expect(ask([sym('ألم بالبطن')]).flat()).not.toContain('late_period');
    expect(ask([sym('ألم بالبطن')], { sex: 'female', ageMonths: 360, pregnant: null }).flat()).toContain('late_period');
    expect(ask([sym('ألم بالبطن')], { sex: 'female', ageMonths: 360, pregnant: true }).flat()).not.toContain('late_period');
  });
  it('mixes up neither confusion with a blow nor a denied symptom with a real one', () => {
    expect(ask([sym('لخبطة')]).flat()).not.toContain('bleeding_on');
    expect(ask([sym('مفيش كحة')]).flat()).toEqual([]);
  });
  it('drops answers when their symptom goes, and unknown keys', () => {
    const given = { chest_spreads: true, breathless: false, constructor: true, nonsense: true, chest_sweat: 'yes' };
    expect(currentAnswers(given, [sym('ألم بالصدر')], adult)).toEqual({ chest_spreads: true, breathless: false });
    expect(currentAnswers(given, [sym('صداع')], adult)).toEqual({});
  });
  it('a yes raises the level; a no or no answer never does', () => {
    expect(level({ symptoms: [sym('ألم بالصدر')] })).toBe('urgent');
    expect(level({ symptoms: [sym('ألم بالصدر')], answers: { chest_spreads: true } })).toBe('emergency');
    expect(said({ symptoms: [sym('ألم بالصدر')], answers: { breathless: true } })).toContain('Chest pain with shortness of breath');
    expect(level({ symptoms: [sym('صداع')], answers: { head_sudden: true } })).toBe('emergency');
    expect(level({ symptoms: [sym('تنميل بالأطراف')], answers: { one_side: true } })).toBe('emergency');
    expect(level({ symptoms: [sym('طفح جلدي')], answers: { purpura: true } })).toBe('urgent');
    expect(level({ symptoms: [sym('ارتفاع في الحرارة')], answers: { purpura: true } })).toBe('emergency');
    const no = Object.fromEntries(QUESTION_KEYS.map((k) => [k, false]));
    expect(level({ symptoms: [sym('صداع')], answers: no })).toBe('routine');
  });
  it('every yes with a stated level reaches it', () => {
    for (const k of QUESTION_KEYS) {
      const q: Question = QUESTIONS[k];
      if (q.level) expect(safetyFindings(patient({ answers: { [k]: true } })).some((f) => f.level === q.level && f.en === q.en), k).toBe(true);
    }
  });
});

describe('symptom groups', () => {
  it('uses ready symptoms only, and adds each once', () => {
    const ready = readyChoices('complaint').map((c) => c.ar);
    for (const g of GROUPS) {
      for (const s of g.symptoms) expect(ready, s).toContain(s);
      const once = addGroup([], g, 'en');
      expect(once).toHaveLength(g.symptoms.length);
      expect(addGroup(once, g, 'en')).toEqual(once);
    }
  });
});

describe('specialty lists', () => {
  it('has lists for a specialty by its Arabic name, and none for an unknown one', () => {
    expect(presetFor(' عيون ')?.specialty_en).toBe('Ophthalmology');
    for (const none of [null, undefined, '', 'تخصص مش موجود']) expect(presetFor(none)).toBeNull();
    expect(new Set(INTAKE_PRESETS.map((p) => p.specialty_ar)).size).toBe(INTAKE_PRESETS.length);
  });
  it('never repeats an item inside one list, and names each in both languages', () => {
    for (const p of INTAKE_PRESETS) {
      for (const list of [p.conditions, p.symptoms]) {
        expect(list.length, p.specialty_en).toBeGreaterThanOrEqual(6);
        expect(new Set(list).size, p.specialty_en).toBe(list.length);
        for (const lang of ['ar', 'en'] as const) expect(new Set(list.map((k) => INTAKE_ITEMS[k][lang])).size, p.specialty_en).toBe(list.length);
      }
    }
    for (const item of Object.values(INTAKE_ITEMS)) expect(item.ar && item.en).toBeTruthy();
  });
  it('stores a fixed condition as its key and any other by name', () => {
    expect(conditionValue('diabetes', 'en')).toBe('diabetes');
    expect(itemLabel('diabetes', 'en')).toBe('Diabetes');
    expect(conditionValue('glaucoma', 'en')).toBe('Glaucoma');
    expect(conditionValue('glaucoma', 'ar')).toBe(INTAKE_ITEMS.glaucoma.ar);
  });
  it('lets the safety checks see what a specific condition implies', () => {
    expect(withImpliedConditions(['Heart failure', 'النقرس'])).toEqual(['Heart failure', 'النقرس', 'heart_disease']);
    expect(withImpliedConditions([INTAKE_ITEMS.lymphoma.ar, 'cancer'])).toEqual([INTAKE_ITEMS.lymphoma.ar, 'cancer']);
    expect(withImpliedConditions(['Glaucoma'])).toEqual(['Glaucoma']);
    // Fever with cancer is one of the fixed checks.
    const fever = { vitals: { temperature: 38.5 } };
    const plain = said({ ...fever, conditions: ['Lymphoma'] });
    const implied = said({ ...fever, conditions: withImpliedConditions(['Lymphoma']) });
    expect(implied.length).toBeGreaterThan(plain.length);
    expect(implied).toEqual(said({ ...fever, conditions: ['cancer'] }));
  });
  it('turns dictated speech into one symptom per part', () => {
    const list = dictatedSymptoms([sym('صداع')], 'صداع، ألم في الرقبة. حرارة 39.4 من امبارح\n\nو , a');
    expect(list.map((s) => s.name)).toEqual(['صداع', 'ألم في الرقبة', 'حرارة 39.4 من امبارح']);
    expect(dictatedSymptoms([], 'Chest pain, shortness of breath; sweating.').map((s) => s.name)).toEqual(['Chest pain', 'shortness of breath', 'sweating']);
    expect(dictatedSymptoms([], '  ')).toEqual([]);
  });
});

// ---- the route
const h = vi.hoisted(() => ({ signedIn: true, role: 'doctor', answer: '' as string | Error, sent: '', system: '' }));
vi.mock('@/lib/auth/doctor-account', () => ({ authenticateDoctorWorkspace: async () => (h.signedIn ? { id: 'd1', actor: { role: h.role } } : null) }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (req: { system: string; messages: { content: string }[] }) => {
        h.sent = req.messages[0]!.content;
        h.system = req.system;
        if (h.answer instanceof Error) throw h.answer;
        return { stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: h.answer }] };
      },
    };
  },
}));
import { POST } from '@/app/api/doctor/quick-intake/route';

const ai = (urgency: string) => JSON.stringify({ urgency, specialty_ar: 'باطنة', summary_ar: 'ملخص', risk_factors: [], suggested_next_steps: ['خطوة'], red_flags: [], why_urgency: 'سبب', do_now: ['قيس الضغط'], possible_causes: [{ name: 'التهاب شعبي', kind: 'likely', points_to: ['كحة'] }, { name: '', kind: 'likely' }, null, { name: 'جلطة رئة', kind: 'rule_out' }, { name: 'ربو', kind: 'odd', points_to: ['كحة'] }] });
const post = async (body: Record<string, unknown>) => {
  // The route only reads the body here.
  const res = await POST(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) as never);
  return { status: res.status, body: await res.json() };
};
const base = { biological_sex: 'male', age: 45, symptoms: [{ name: 'كحة', since: 'من يومين', severity: 'mild' }], locale: 'en' };

describe('/api/doctor/quick-intake', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    h.signedIn = true;
    h.role = 'doctor';
    h.answer = ai('routine');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  it('keeps the AI level when nothing is wrong, and sends everything entered', async () => {
    const entered = { ...base, vitals: { pulse: 80 }, allergies: ['البنسلين'], medicines: ['وارفارين'], chronic_conditions: ['asthma', 'النقرس'] };
    const r = await post({ ...entered, locale: 'ar' });
    expect(r.body).toMatchObject({ urgency_level: 'routine', safety: [], complete: true });
    for (const x of ['كحة، من يومين، خفيف', 'النبض: 80', 'البنسلين', 'وارفارين', 'ربو', 'النقرس', 'لم تُقَس']) expect(h.sent).toContain(x);
  });
  it('asks in English from the English page, so the answer is not half Arabic', async () => {
    await post({ ...base, biological_sex: 'female', age: 30, vitals: { pulse: 80 }, chronic_conditions: ['asthma'], answers: { fever: false, blood_cough: true } });
    for (const x of ['Patient details:', 'Sex: female', 'Pregnant: not asked', 'Pulse: 80', 'Asthma', 'Not measured', 'كحة, من يومين, mild', '- Present: ', '- Absent: ', 'Safety checks (lowest urgency allowed: urgent)']) expect(h.sent).toContain(x);
    // Only what the doctor typed may be Arabic.
    expect(h.sent.replace(/كحة|من يومين/g, '')).not.toMatch(/[\u0600-\u06FF]/);
    expect(h.system).toContain('Write every text value in the JSON in English');
    expect(h.system).not.toMatch(/[\u0600-\u06FF]/);
    await post({ ...base, locale: 'ar' });
    expect(h.system).toMatch(/[\u0600-\u06FF]/);
  });
  it('never lets the AI go below the safety checks, but lets it go above', async () => {
    const low = await post({ ...base, vitals: { oxygen: 88 } });
    expect(low.body).toMatchObject({ urgency_level: 'emergency', urgency_label_ar: 'Emergency', safety: [{ level: 'emergency', text: 'Low oxygen: 88%' }] });
    h.answer = ai('emergency');
    expect((await post(base)).body.urgency_level).toBe('emergency');
  });
  it('counts a specific condition from a specialty list as the fixed one it implies', async () => {
    const fever = { ...base, vitals: { temperature: 38.5 } };
    const withCancer = (await post({ ...fever, chronic_conditions: ['cancer'] })).body;
    const withLymphoma = (await post({ ...fever, chronic_conditions: ['Lymphoma'] })).body;
    expect(withLymphoma.safety).toEqual(withCancer.safety);
    expect(withLymphoma.safety.length).toBeGreaterThan((await post({ ...fever, chronic_conditions: ['Glaucoma'] })).body.safety.length);
    // The AI is told what was entered, not the implied key.
    expect(h.sent).not.toContain('Cancer');
  });
  it('still warns when the AI does not answer, and never invents a routine', async () => {
    for (const bad of [new Error('down'), 'sorry']) {
      h.answer = bad;
      expect((await post({ ...base, vitals: { oxygen: 88 } })).body).toMatchObject({ urgency_level: 'emergency', complete: false });
      expect((await post(base)).status).toBeGreaterThanOrEqual(500);
    }
    delete process.env.ANTHROPIC_API_KEY;
    expect((await post({ ...base, vitals: { oxygen: 88 } })).body.complete).toBe(false);
  });
  it('says when pregnancy was not asked, and ignores it where it cannot apply', async () => {
    const woman = { ...base, biological_sex: 'female', age: 30, locale: 'ar' };
    await post(woman);
    expect(h.sent).toContain('حامل: لم تُسأل');
    await post({ ...woman, pregnant: true });
    expect(h.sent).toContain('حامل: نعم');
    await post({ ...base, pregnant: true, locale: 'ar' });
    expect(h.sent).not.toContain('حامل');
  });
  it('tells the AI what is present, absent and not asked', async () => {
    const asked = { ...base, symptoms: [sym('كحة')], answers: { fever: false, blood_cough: true, belly_hard: true } };
    await post({ ...asked, locale: 'ar' });
    expect(h.sent).toContain('- موجود: كحة بدم');
    expect(h.sent).toContain('- غير موجود: ارتفاع في الحرارة');
    expect(h.sent).toMatch(/لم يُسأل عنه: .*ضيق في التنفس/);
    // Not a question a cough asks.
    expect(h.sent).not.toContain('البطن');
    const r = await post(asked);
    expect(r.body).toMatchObject({ urgency_level: 'urgent', safety: [{ text: 'Coughing blood' }] });
  });
  it('gives the doctor clean causes and the reason', async () => {
    const r = await post(base);
    expect(r.body).toMatchObject({ for_doctor: true, why: 'سبب', now_steps: ['قيس الضغط'], next_steps: ['خطوة'] });
    expect(r.body.possible_causes).toEqual([
      { name: 'التهاب شعبي', kind: 'likely', points_to: ['كحة'], points_against: [], confirm: [] },
      { name: 'ربو', kind: 'likely', points_to: ['كحة'], points_against: [], confirm: [] },
    ]);
  });
  it('sends an assistant no causes, summary or doctor steps', async () => {
    for (const [role, extra] of [['assistant', {}], ['assistant', { as_assistant: false }], ['doctor', { as_assistant: true }]] as const) {
      h.role = role;
      const r = await post({ ...base, ...extra });
      expect(r.body).toMatchObject({ for_doctor: false, possible_causes: [], summary_ar: '', next_steps: [], why: 'سبب', now_steps: ['قيس الضغط'] });
      expect(JSON.stringify(r.body)).not.toContain('التهاب شعبي');
    }
    h.answer = new Error('down');
    expect((await post({ ...base, vitals: { oxygen: 88 } })).body.summary_ar).toContain('did not answer');
  });
  it('explains a level the checks raised', async () => {
    expect((await post({ ...base, vitals: { oxygen: 88 } })).body.why).toBe('The fixed safety checks raised the level because of: Low oxygen: 88%');
  });
  it('accepts the older request shape and months', async () => {
    expect((await post({ sex: 'female', age: 30, conditions: ['diabetes'], symptoms_text: '- ألم بالصدر، شديد', locale: 'en' })).body.urgency_level).toBe('urgent');
    expect((await post({ ...base, age: 2, age_unit: 'months', vitals: { temperature: 38.2 } })).body.urgency_level).toBe('emergency');
  });
  it('refuses bad input', async () => {
    h.signedIn = false;
    expect((await post(base)).status).toBe(401);
    h.signedIn = true;
    for (const bad of [{ biological_sex: 'x' }, { age: '45' }, { age: 200 }, { symptoms: [] }, { vitals: { temperature: 98 } }, { vitals: { pulse: 'abc' } }]) {
      expect((await post({ ...base, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
  });
});
