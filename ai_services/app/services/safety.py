"""Pain, dizziness, fever and other warning signs. These always get the same plain, fixed answer: stop, rest, and see a doctor when it goes on.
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
# Not an illness of the person: "no fever", "hay fever", "a sick pump", "flu shot", "my son has a fever", "covid two years ago"
_NOT_ILL = re.compile(
    r"\b(?:no|without|zero)\s+(?:more\s+|any\s+|longer\s+)?(?:a\s+)?(?:fever|temperature|flu|cold|illness|diarrh?oea)\b|"
    r"\b(?:cabin|hay|dance|yellow|night|gym)\s+fever\b|"
    r"\b(?:not|never|no longer|isn'?t|don'?t|doesn'?t|didn'?t|haven'?t)\s+(?:have\s+|had\s+|feel(?:ing)?\s+|got\s+|been\s+|get\s+|running\s+)?(?:a\s+|any\s+)?(?:fever(?:ish)?|temperature|flu|covid|sick|ill)\b|"
    r"\bsick\s+(?:of|and tired|pump|workout|session|gains|beats?|playlist)\b|"
    r"\b(?:flu|influenza|covid(?:[- ]?19)?)\s+(?:shot|jab|vaccine|vaccination|booster|season|test)\b|"
    r"\b(?:son|daughter|kid|child|baby|wife|husband|mom|mum|mother|dad|father|brother|sister|friend|partner|roommate|colleague|dog|cat)(?:'?s)?\s+(?:(?:has|had|is|was|got|caught)\s+)?(?:\w+\s+){0,2}?(?:fever|temperature|flu|covid|cold|sick|ill|unwell)\b|"
    r"\b(?:fever|flu|covid(?:[- ]?19)?|sick|ill)\b\s+(?:\w+\s+){0,2}?(?:last\s+(?:month|year|summer|winter|spring|autumn)|(?:months?|years?)\s+ago)\b",
    re.I,
)
_ILL = re.compile(
    r"\bfever(?:s|ish)?\b|\bfevar\b|"
    r"\b(?:have|having|has|got|running|run)\s+(?:a\s+)?(?:slight\s+|mild\s+|low\s+|high\s+)?temperature\b|\bmy\s+(?:body\s+)?temperature\b|"
    r"\b(?:flu|influenza|covid(?:[- ]?19)?|dengue|malaria|typhoid)\b|\bdiarrh?oea\b|\bloose motions?\b|\bfood poisoning\b|\bstomach (?:bug|flu|infection)\b|"
    r"\b(?:have|having|got|caught|with)\s+a\s+(?:bad\s+|heavy\s+|terrible\s+|slight\s+|common\s+)?cold\b(?!\s+(?:showers?|drinks?|brew|coffee|water|baths?|beer|lunch|meal|salad|packs?|plunge|room|gym|garage|one)\b)|\bcaught (?:a )?cold\b|"
    r"\b(?:i'?m|am|feel|feeling|felt|fell|been|being|got|while|when)\s+(?:(?:so|very|really|quite|a bit|bit|a little|too|still|kind of|i'?m|i am)\s+)?(?:sick|ill|unwell)\b|"
    r"\b(?:not|don'?t|do not)\s+feel(?:ing)?\s+(?:very\s+|so\s+|too\s+)?well\b",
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
    if _ILL.search(_NOT_ILL.sub(" ", text)):
        return (
            "Please do not train while you have a fever or feel ill, and stop if you have already started: exercise puts extra strain on your heart and can make "
            "you worse. Rest and drink plenty of water. See a doctor if the fever reaches about 39 °C (102 °F), lasts longer than three days, or you feel much worse. "
            "If you have trouble breathing, chest pain, confusion or a stiff neck, call your local emergency number. Start again only when you have had no fever for at "
            f"least a full day without medicine and feel well again, and then with a short, easy session.\n\n{_FIXED}"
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
