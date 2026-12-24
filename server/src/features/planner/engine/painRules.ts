import { complaintText, symptomKind } from '../../ai/symptoms';
import { COMPREHENSIVE_EXERCISE_CATALOG } from './exerciseCatalog';

/**
 * Which exercises must not get harder after a workout note about pain or another warning sign. When in doubt an exercise counts as
 * affected: staying at the same target costs nothing, a harder one for a sore joint can. Pure: no I/O.
 */

const LOWER = /\b(?:knees?|legs?|thighs?|quads?|quadriceps|hamstrings?|cal(?:f|ves)|shins?|ankles?|foot|feet|toes?|heels?|hips?|groin|glutes?|achilles|acl|mcl|meniscus)\b/i;
const UPPER = /\b(?:shou?lders?|arms?|elbows?|wrists?|hands?|fingers?|thumbs?|biceps?|triceps?|forearms?|neck|traps?|rotator|collarbone|armpits?|ribs?)\b/i;
const BACK = /\b(?:back|spine|spinal|lats?|tailbone|sciatica?)\b/i;
const NOT_THE_BACK = /\b(?:came|come|coming|go|going|went|get|getting|got|cut|step(?:ped)?|welcome|am|i'?m)\s+back\b/ig;
const CORE = /\b(?:abs?|abdomen|abdominals?|core|obliques?)\b/i;
const EVERYWHERE = /\b(?:head|headaches?|stomach(?:aches?)?|whole body|full body|all over|everywhere|everything)\b/i;

// "the knee pain is gone", "my sprained ankle has healed": said when it is over
const OVER = /(?<!\bchest\s)\b(?:pains?|injury|swelling|sprain|strain|fever|cold|cough|dizziness)\s+(?:(?:is|has|are|now|all|completely|fully|finally)\s+){0,3}(?:gone|healed|disappeared)\b|\b(?:sprained|twisted|injured|strained|pulled)\s+\w+\s+(?:is|has)\s+(?:(?:now|all|fully|completely)\s+){0,2}(?:healed|fine|ok(?:ay)?)\b/ig;

const LEG_PATTERNS = new Set(['squat', 'hinge', 'lunge_single_leg', 'calf', 'conditioning_circuit', 'conditioning_hiit', 'conditioning_carry']);
const PULLS_AND_PRESSES = new Set(['horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull', 'rear_delt', 'shoulder_abduction', 'elbow_flexion', 'elbow_extension', 'anti_extension', 'conditioning_circuit', 'conditioning_hiit', 'conditioning_carry']);

export interface NotedExercise { exerciseName: string; equipment?: string }
export interface NoteRule {
  /** True when this exercise must not get harder. */
  affects: (ex: NotedExercise) => boolean;
  /** "pain" for one part of the body, "unwell" for illness, dizziness and urgent signs. */
  kind: 'pain' | 'unwell';
}

/** What a workout note says about training on, or null when it mentions no warning sign. */
export const ruleFromNotes = (notes: unknown): NoteRule | null => {
  const note = typeof notes === 'string' ? notes.replace(/\u2019/g, "'").replace(OVER, ' ') : '';
  const sign = symptomKind(note);
  if (!sign) return null;
  if (sign !== 'pain') return { kind: 'unwell', affects: () => true };

  const text = complaintText(note).replace(NOT_THE_BACK, ' ').replace(/\bbackaches?\b/ig, 'back ache');
  const [lower, upper, back, core] = [LOWER, UPPER, BACK, CORE].map((r) => r.test(text));
  if (EVERYWHERE.test(text) || !(lower || upper || back || core)) return { kind: 'pain', affects: () => true };

  return {
    kind: 'pain',
    affects: ({ exerciseName, equipment }) => {
      const item = COMPREHENSIVE_EXERCISE_CATALOG.find((c) => c.name.toLowerCase() === exerciseName.trim().toLowerCase());
      if (!item) return true; // an exercise of their own: nobody knows what it loads
      const uses = (...muscles: string[]) => [item.targetMuscle as string, ...item.secondaryMuscles].some((m) => muscles.some((x) => m.toLowerCase().includes(x)));
      const pattern = item.movementPattern as string;
      const weighted = (equipment ?? item.equipment) !== 'bodyweight';
      return (
        (lower && (uses('leg', 'quad', 'hamstring', 'glute', 'calf', 'calves') || LEG_PATTERNS.has(pattern))) ||
        (upper && (uses('chest', 'shoulder', 'delt', 'bicep', 'tricep', 'forearm', 'trap') || PULLS_AND_PRESSES.has(pattern) || weighted)) ||
        (back && (uses('back', 'lat', 'core', 'abs', 'leg', 'hamstring', 'glute') || weighted)) ||
        (core && (uses('core', 'abs', 'oblique', 'back') || LEG_PATTERNS.has(pattern)))
      );
    },
  };
};
