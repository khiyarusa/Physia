import { MISSIONS_CONFIG, type MissionLabId } from '../config/missions';
import { validateSceneDocument } from '../sim/validation';
import { parseCheckExpr, collectQuantities } from './check-expr';
import { isRegisteredQuantity } from './registry';
import type { LocalizedText, MissionDef, MissionStep } from './types';

export interface MissionParseIssue {
  readonly path: string;
  readonly message: string;
}

export interface MissionParseResult {
  readonly ok: boolean;
  readonly mission?: MissionDef;
  readonly errors: readonly MissionParseIssue[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function isLocalized(v: unknown): v is LocalizedText {
  return (
    isRecord(v) &&
    typeof v.en === 'string' &&
    typeof v.fa === 'string' &&
    v.en.trim().length > 0 &&
    v.fa.trim().length > 0
  );
}

function checkLocalized(
  value: unknown,
  path: string,
  errors: MissionParseIssue[],
  minLen = 2,
): void {
  if (!isLocalized(value)) {
    errors.push({ path, message: 'requires non-empty en and fa strings' });
    return;
  }
  if (value.en.trim().length < minLen || value.fa.trim().length < minLen) {
    errors.push({ path, message: `too short (min ${minLen})` });
  }
  if (value.en.trim() === value.fa.trim()) {
    errors.push({ path, message: 'fa must be translated, not identical to en' });
  }
  if (!/[\u0600-\u06FF]/.test(value.fa)) {
    errors.push({ path, message: 'fa must contain Persian text' });
  }
  if (/[\u0400-\u04FF]/.test(value.fa) || /[\u0400-\u04FF]/.test(value.en)) {
    errors.push({ path, message: 'contains Cyrillic characters' });
  }
}

const BANNED_COPY = [
  /simulat(e|es|ing|ion of) quantum mechanics/i,
  /solve einstein'?s equations/i,
  /observer creates reality/i,
  /consciousness creates/i,
  /mass increases with speed/i,
  /official (curriculum|endorsement)/i,
];

export function parseMission(raw: unknown): MissionParseResult {
  const errors: MissionParseIssue[] = [];
  if (!isRecord(raw)) {
    return { ok: false, errors: [{ path: '', message: 'mission must be an object' }] };
  }
  if (raw.schemaVersion !== 1) errors.push({ path: 'schemaVersion', message: 'must be 1' });
  if (typeof raw.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(raw.id)) {
    errors.push({ path: 'id', message: 'kebab-case id required' });
  }
  if (typeof raw.version !== 'number' || raw.version < 1) {
    errors.push({ path: 'version', message: 'positive number required' });
  }
  const lab = raw.lab as MissionLabId;
  if (!MISSIONS_CONFIG.labs.includes(lab)) {
    errors.push({ path: 'lab', message: 'unknown lab' });
  }
  checkLocalized(raw.title, 'title', errors);
  checkLocalized(raw.hook, 'hook', errors, 12);
  checkLocalized(raw.law, 'law', errors, 12);
  checkLocalized(raw.accessibility, 'accessibility', errors, 10);
  if (typeof raw.modelCardRef !== 'string' || !raw.modelCardRef.includes(':')) {
    errors.push({ path: 'modelCardRef', message: 'expected <lab>:<preset-file> reference' });
  }
  if (
    typeof raw.difficulty !== 'number' ||
    !Number.isInteger(raw.difficulty) ||
    raw.difficulty < MISSIONS_CONFIG.content.minDifficulty ||
    raw.difficulty > MISSIONS_CONFIG.content.maxDifficulty
  ) {
    errors.push({ path: 'difficulty', message: 'integer 1..5 required' });
  }
  if (
    typeof raw.estimatedMinutes !== 'number' ||
    raw.estimatedMinutes < MISSIONS_CONFIG.content.minEstimatedMinutes ||
    raw.estimatedMinutes > MISSIONS_CONFIG.content.maxEstimatedMinutes
  ) {
    errors.push({ path: 'estimatedMinutes', message: '2..15 minutes required' });
  }
  if (!Array.isArray(raw.curriculumTags) || raw.curriculumTags.length === 0) {
    errors.push({ path: 'curriculumTags', message: 'non-empty array required' });
  }
  if (!Array.isArray(raw.prerequisites)) {
    errors.push({ path: 'prerequisites', message: 'array required' });
  }
  if (!isRecord(raw.elegance)) errors.push({ path: 'elegance', message: 'object required' });

  // Scene setup
  const setupResult = validateSceneDocument(raw.setup);
  if (!setupResult.valid) {
    errors.push({
      path: 'setup',
      message: `invalid scene: ${setupResult.errors
        .slice(0, 3)
        .map((e) => e.path ?? e.code)
        .join(', ')}`,
    });
  }

  // Steps
  const stepIds: string[] = [];
  const stepsRaw = raw.steps;
  if (
    !Array.isArray(stepsRaw) ||
    stepsRaw.length < MISSIONS_CONFIG.content.minSteps ||
    stepsRaw.length > MISSIONS_CONFIG.content.maxSteps
  ) {
    errors.push({
      path: 'steps',
      message: `must contain ${MISSIONS_CONFIG.content.minSteps}..${MISSIONS_CONFIG.content.maxSteps} steps`,
    });
  }
  if (Array.isArray(stepsRaw)) {
    stepsRaw.forEach((stepRaw, i) => {
      if (!isRecord(stepRaw)) {
        errors.push({ path: `steps[${i}]`, message: 'object required' });
        return;
      }
      const id = typeof stepRaw.id === 'string' ? stepRaw.id : '';
      if (!id) errors.push({ path: `steps[${i}].id`, message: 'id required' });
      stepIds.push(id);
      checkLocalized(stepRaw.goalText, `steps[${i}].goalText`, errors);
      checkLocalized(stepRaw.onComplete, `steps[${i}].onComplete`, errors, 8);
      if (typeof stepRaw.check !== 'string') {
        errors.push({ path: `steps[${i}].check`, message: 'string check expression required' });
      } else {
        const parsed = parseCheckExpr(stepRaw.check);
        if (!parsed.ok) {
          errors.push({
            path: `steps[${i}].check`,
            message: `parse error at ${parsed.pos}: ${parsed.error}`,
          });
        } else {
          for (const q of collectQuantities(parsed.ast)) {
            if (!isRegisteredQuantity(q)) {
              errors.push({ path: `steps[${i}].check`, message: `unregistered quantity '${q}'` });
            }
          }
        }
      }
      if (
        !Array.isArray(stepRaw.hints) ||
        stepRaw.hints.length !== MISSIONS_CONFIG.content.hintsPerStep
      ) {
        errors.push({ path: `steps[${i}].hints`, message: 'exactly 3 hints required' });
      } else {
        const seen = new Set<string>();
        stepRaw.hints.forEach((h, hi) => {
          checkLocalized(h, `steps[${i}].hints[${hi}]`, errors, 6);
          if (isRecord(h) && typeof h.en === 'string') {
            const key = h.en.trim().toLowerCase();
            if (seen.has(key)) {
              errors.push({ path: `steps[${i}].hints[${hi}]`, message: 'duplicate hint text' });
            }
            seen.add(key);
            if (/^(try again|think harder|hint)$/i.test(key)) {
              errors.push({ path: `steps[${i}].hints[${hi}]`, message: 'generic filler hint' });
            }
          }
        });
      }
      if (isRecord(stepRaw.watch)) {
        const w = stepRaw.watch;
        if (
          typeof w.quantity !== 'string' ||
          !isRegisteredQuantity(w.quantity) ||
          typeof w.target !== 'number' ||
          !['>=', '<=', '==', '>', '<'].includes(String(w.op))
        ) {
          errors.push({ path: `steps[${i}].watch`, message: 'invalid watch specification' });
        }
      }
      if (stepRaw.solution !== undefined) {
        checkLocalized(stepRaw.solution, `steps[${i}].solution`, errors, 8);
      }
    });
    if (new Set(stepIds).size !== stepIds.length) {
      errors.push({ path: 'steps', message: 'duplicate step ids' });
    }
  }

  // Predict
  const predictions = raw.predict;
  if (!Array.isArray(predictions)) {
    errors.push({ path: 'predict', message: 'array required' });
  } else if (
    raw.id &&
    predictions.length > 0 &&
    predictions.length / Math.max(1, stepIds.length) < 0 // placeholder; share validated in content test
  ) {
    // no-op
  }
  if (Array.isArray(predictions)) {
    predictions.forEach((qRaw, qi) => {
      if (!isRecord(qRaw)) {
        errors.push({ path: `predict[${qi}]`, message: 'object required' });
        return;
      }
      if (typeof qRaw.id !== 'string' || !qRaw.id) {
        errors.push({ path: `predict[${qi}].id`, message: 'id required' });
      }
      if (typeof qRaw.atStep !== 'string' || !stepIds.includes(qRaw.atStep)) {
        errors.push({ path: `predict[${qi}].atStep`, message: 'must name a mission step' });
      }
      checkLocalized(qRaw.question, `predict[${qi}].question`, errors, 8);
      checkLocalized(qRaw.explanation, `predict[${qi}].explanation`, errors, 8);
      if (!Array.isArray(qRaw.options) || qRaw.options.length < 3 || qRaw.options.length > 4) {
        errors.push({ path: `predict[${qi}].options`, message: '3..4 options required' });
      } else {
        let correctCount = 0;
        const optIds = new Set<string>();
        qRaw.options.forEach((o, oi) => {
          if (!isRecord(o)) {
            errors.push({ path: `predict[${qi}].options[${oi}]`, message: 'object required' });
            return;
          }
          if (typeof o.id !== 'string' || !o.id || optIds.has(o.id)) {
            errors.push({
              path: `predict[${qi}].options[${oi}].id`,
              message: 'unique id required',
            });
          } else optIds.add(o.id);
          checkLocalized(o.text, `predict[${qi}].options[${oi}].text`, errors, 2);
          if (o.correct === true) correctCount += 1;
          if (o.correct !== true) {
            checkLocalized(o.feedback, `predict[${qi}].options[${oi}].feedback`, errors, 8);
          }
        });
        if (correctCount !== 1) {
          errors.push({
            path: `predict[${qi}].options`,
            message: `exactly one correct option required (found ${correctCount})`,
          });
        }
      }
    });
  }

  // Reference replay script
  if (
    !isRecord(raw.reference) ||
    !Array.isArray(raw.reference.stages) ||
    raw.reference.stages.length === 0
  ) {
    errors.push({ path: 'reference', message: 'reference.stages array required' });
  } else {
    raw.reference.stages.forEach((s, si) => {
      if (!isRecord(s)) {
        errors.push({ path: `reference.stages[${si}]`, message: 'object required' });
        return;
      }
      if (s.doc !== undefined) {
        const r = validateSceneDocument(s.doc);
        if (!r.valid)
          errors.push({ path: `reference.stages[${si}].doc`, message: 'invalid scene' });
      }
      if (s.commands !== undefined && !Array.isArray(s.commands)) {
        errors.push({ path: `reference.stages[${si}].commands`, message: 'array required' });
      }
      if (
        s.advanceSteps !== undefined &&
        (typeof s.advanceSteps !== 'number' || s.advanceSteps < 0)
      ) {
        errors.push({
          path: `reference.stages[${si}].advanceSteps`,
          message: 'non-negative number required',
        });
      }
    });
  }

  const allText = JSON.stringify(raw);
  for (const pattern of BANNED_COPY) {
    if (pattern.test(allText)) {
      errors.push({ path: '', message: `banned copy phrase: ${pattern}` });
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, mission: raw as unknown as MissionDef, errors: [] };
}

export function missionStepSolution(step: MissionStep): LocalizedText | null {
  return step.solution ?? null;
}
