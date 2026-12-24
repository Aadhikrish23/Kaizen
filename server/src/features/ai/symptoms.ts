/**
 * Pain, dizziness and other warning signs when the AI service is down: the same fixed answer as ai_services/app/services/safety.py
 * (keep the two in step; test/symptoms.test.ts compares them).
 */
const NOT_A_COMPLAINT = /\bno pain,? no gain\b|\bpain au chocolat\b|\bpain[- ]?free\b|\b(?:no|without|zero)\s+(?:more\s+|any\s+|knee\s+|back\s+|chest\s+|shoulder\s+)?(?:pains?|dizziness)\b|\b(?:not|never|no longer|isn'?t|don'?t|doesn'?t|didn'?t)\s+(?:feel(?:ing)?\s+|get\s+)?(?:any\s+)?(?:pain(?:ing|ful)?|dizzy|hurt(?:s|ing)?|faint)\b/ig;
const URGENT = /\bchest\b.{0,30}\b(?:pain(?:s|ing|ed)?|hurts?|hurting|tight(?:ness)?|pressure|ache?s?|aching)\b|\b(?:pain(?:s|ing)?|tight(?:ness)?|pressure|hurts?)\b.{0,20}\bchest\b|\bfaint(?:ed|ing|s)?\b|\b(?:pass(?:ed|ing)?|black(?:ed|ing)?)\s+out\b|\bcollaps(?:ed|ing|e)\b|\blost consciousness\b|\b(?:can'?t|cannot|can not|hard to|trouble|difficulty|struggling to)\s+breath(?:e|ing)?\b|\bshort(?:ness)? of breath\b|\bbreathless\b|\bheart\b.{0,20}\b(?:racing|pounding|skipping|irregular|flutter\w*|hurts?|pain(?:s|ing)?)\b|\bpalpitations?\b/i;
const DIZZY = /\bdiz+[iy]\w*|\blight[- ]?headed\w*|\bgiddy\b|\bgiddiness\b|\bvertigo\b|\b(?:room|head)\b.{0,12}\bspinning\b|\bnause\w*|\bvomit\w*|\bblurr(?:y|ed) vision\b/i;
const PAIN = /\bpain(?:s|ful|ing|ed)?\b|\bhurts?\b|\bhurting\b|\binjur(?:y|ed|ies)\b|\bsprain\w*|\bstrained\b|\bswollen\b|\bswelling\b|\bnumb(?:ness)?\b|\btingling\b|\b(?:knee|back|shoulder|wrist|elbow|ankle|hip|neck|head|joint|stomach)s?\s+(?:is\s+|are\s+)?ach(?:e|es|ing)\b|\b(?:head|back|stomach)aches?\b/i;

const FIXED = "This is a fixed safety answer: no AI is answering, and Kaizen cannot judge what is causing this.";
const URGENT_REPLY = "Please stop exercising now and sit or lie down. If you have chest pain, trouble breathing or have fainted, treat it as urgent: call your local emergency number if it is happening now, is severe or does not pass within a few minutes. Even if it passes, see a doctor before you train again.";
const DIZZY_REPLY = "Please stop and rest: sit or lie down until it passes, and drink some water. If you have eaten little today, have something to eat. Do not train again today. If it continues, comes back or gets worse, see a doctor. If you faint, or get chest pain or trouble breathing, call your local emergency number.";
const PAIN_REPLY = "Please stop the exercise that hurts and rest. Do not push through pain. If the pain is strong, there is swelling or numbness, you cannot use that part normally, or it continues for more than a few days, see a doctor before you train it again. When it is gone, start again with an easier version and fewer repetitions.";

/** The fixed answer when the message mentions a warning sign, else null. */
export const symptomReply = (message: string): string | null => {
  const text = message.replace(/\u2019/g, "'").replace(NOT_A_COMPLAINT, ' ');
  const reply = URGENT.test(text) ? URGENT_REPLY : DIZZY.test(text) ? DIZZY_REPLY : PAIN.test(text) ? PAIN_REPLY : null;
  return reply && `${reply}\n\n${FIXED}`;
};
