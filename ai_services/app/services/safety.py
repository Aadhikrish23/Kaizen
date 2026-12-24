"""Pain, dizziness and other warning signs. These always get the same plain, fixed answer: stop, rest, and see a doctor when it goes on.
No model is involved, so the answer is the same whether or not one is available, and it never depends on generated text.
The Express API has the same rules for when this service is down (server/src/features/ai/symptoms.ts): keep the two in step.
"""
import re
from typing import Optional

# Things that are not a complaint: "no pain", "I'm not dizzy", "no pain no gain", the French pastry
_NOT_A_COMPLAINT = re.compile(
    r"\bno pain,? no gain\b|\bpain au chocolat\b|\bpain[- ]?free\b|"
    r"\b(?:no|without|zero)\s+(?:more\s+|any\s+|knee\s+|back\s+|chest\s+|shoulder\s+)?(?:pains?|dizziness)\b|"
    r"\b(?:not|never|no longer|isn'?t|don'?t|doesn'?t|didn'?t)\s+(?:feel(?:ing)?\s+|get\s+)?(?:any\s+)?(?:pain(?:ing|ful)?|dizzy|hurt(?:s|ing)?|faint)\b",
    re.I,
)
_URGENT = re.compile(
    r"\bchest\b.{0,30}\b(?:pain(?:s|ing|ed)?|hurts?|hurting|tight(?:ness)?|pressure|ache?s?|aching)\b|\b(?:pain(?:s|ing)?|tight(?:ness)?|pressure|hurts?)\b.{0,20}\bchest\b|"
    r"\bfaint(?:ed|ing|s)?\b|\b(?:pass(?:ed|ing)?|black(?:ed|ing)?)\s+out\b|\bcollaps(?:ed|ing|e)\b|\blost consciousness\b|"
    r"\b(?:can'?t|cannot|can not|hard to|trouble|difficulty|struggling to)\s+breath(?:e|ing)?\b|\bshort(?:ness)? of breath\b|\bbreathless\b|"
    r"\bheart\b.{0,20}\b(?:racing|pounding|skipping|irregular|flutter\w*|hurts?|pain(?:s|ing)?)\b|\bpalpitations?\b",
    re.I,
)
_DIZZY = re.compile(r"\bdiz+[iy]\w*|\blight[- ]?headed\w*|\bgiddy\b|\bgiddiness\b|\bvertigo\b|\b(?:room|head)\b.{0,12}\bspinning\b|\bnause\w*|\bvomit\w*|\bblurr(?:y|ed) vision\b", re.I)
_PAIN = re.compile(
    r"\bpain(?:s|ful|ing|ed)?\b|\bhurts?\b|\bhurting\b|\binjur(?:y|ed|ies)\b|\bsprain\w*|\bstrained\b|\bswollen\b|\bswelling\b|\bnumb(?:ness)?\b|\btingling\b|"
    r"\b(?:knee|back|shoulder|wrist|elbow|ankle|hip|neck|head|joint|stomach)s?\s+(?:is\s+|are\s+)?ach(?:e|es|ing)\b|\b(?:head|back|stomach)aches?\b",
    re.I,
)

_FIXED = "This is a fixed safety answer: no AI is answering, and Kaizen cannot judge what is causing this."


def symptom_reply(message: str) -> Optional[str]:
    """The fixed answer when the message mentions a warning sign, else None."""
    text = _NOT_A_COMPLAINT.sub(" ", message.replace("\u2019", "'"))
    if _URGENT.search(text):
        return (
            "Please stop exercising now and sit or lie down. If you have chest pain, trouble breathing or have fainted, treat it as urgent: "
            "call your local emergency number if it is happening now, is severe or does not pass within a few minutes. "
            f"Even if it passes, see a doctor before you train again.\n\n{_FIXED}"
        )
    if _DIZZY.search(text):
        return (
            "Please stop and rest: sit or lie down until it passes, and drink some water. If you have eaten little today, have something to eat. "
            "Do not train again today. If it continues, comes back or gets worse, see a doctor. If you faint, or get chest pain or trouble breathing, "
            f"call your local emergency number.\n\n{_FIXED}"
        )
    if _PAIN.search(text):
        return (
            "Please stop the exercise that hurts and rest. Do not push through pain. If the pain is strong, there is swelling or numbness, you cannot use that "
            "part normally, or it continues for more than a few days, see a doctor before you train it again. When it is gone, start again with "
            f"an easier version and fewer repetitions.\n\n{_FIXED}"
        )
    return None
