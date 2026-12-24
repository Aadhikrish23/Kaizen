"""Pain, dizziness, fever and other warning signs. These always get the same plain, fixed answer: stop, rest, and see a doctor when it goes on.
No model is involved, so the answer is the same whether or not one is available, and it never depends on generated text.
The Express API has the same rules for when this service is down (server/src/features/ai/symptoms.ts): keep the two in step.
"""
import re
from typing import Optional

# Things that are not a complaint: "no pain", "I'm not dizzy", "no pain no gain", the French pastry, "how to avoid injuries", someone else's or an old injury
_NOT_A_COMPLAINT = re.compile(
    r"\b(?:not|never|didn'?t|haven'?t|hasn'?t|without|avoid(?:ing)?|prevent(?:ing)?)\s+(?:to\s+|have\s+|had\s+|get(?:ting)?\s+|an?\s+|any\s+)?(?:twist(?:ed|ing)?|roll(?:ed|ing)?|pull(?:ed|ing)?|torn?|tear(?:ing)?|strain(?:ed|ing|s)?|sprain(?:ed|ing|s)?|injur(?:y|ies|ed|ing))\b|"
    r"\b(?:son|daughter|kid|child|baby|wife|husband|mom|mum|mother|dad|father|brother|sister|friend|partner|roommate|colleague)\s+(?:has\s+|had\s+|just\s+)?(?:twisted|rolled|sprained|strained|pulled|tore|broke|fractured|dislocated|injured|hurt)\s+(?=(?:his|her|their|an?|the)\b)|"
    r"\b(?:twisted|rolled|sprained|strained|pulled|tore|broke|fractured|dislocated|injured|hurt)\s+(?:\w+\s+){1,4}?(?:last\s+year|years?\s+ago)\b|"
    r"\bstrained\s+(?:greek\s+)?(?:yogh?urt|curd|dahi|tomato(?:es)?|tea|milk|juice)\b|"
    r"\bno pain,? no gain\b|\bpain au chocolat\b|\bpain[- ]?free\b|"
    r"\b(?:no|without|zero)\s+(?:more\s+|any\s+)?(?:(?:knee|back|chest|shoulder|wrist|elbow|ankle|hip|neck|leg|foot|arm|muscle|joint)\s+)?(?:pains?|dizziness)\b|(?<!\bchest\s)\b(?:pains?|swelling|dizziness)\s+(?:(?:is|are|has|have|now|all|completely|fully|finally)\s+){0,3}(?:gone|disappeared|went\s+away)\b|"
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
    r"\b(?:no|without|zero)\s+(?:more\s+|any\s+|longer\s+)?(?:a\s+)?(?:fever|temperature|flu|cold|cough(?:ing)?|sore throat|illness|diarrh?oea)(?:\s+(?:or|nor)\s+(?:an?\s+)?(?:fever|temperature|flu|cold|cough(?:ing)?|sore throat|illness|diarrh?oea))*\b|"
    r"\b(?:cabin|hay|dance|yellow|night|gym)\s+fever\b|"
    r"\b(?:not|never|no longer|isn'?t|don'?t|doesn'?t|didn'?t|haven'?t)\s+(?:have\s+|had\s+|feel(?:ing)?\s+|got\s+|been\s+|get\s+|running\s+)?(?:a\s+|any\s+)?(?:fever(?:ish)?|temperature|flu|covid|cold|cough(?:ing)?|sore throat|sick|ill)(?:\s+(?:or|nor)\s+(?:an?\s+)?(?:fever|temperature|flu|cold|cough(?:ing)?|sore throat|illness|diarrh?oea))*\b|"
    r"\bsick\s+(?:of|and tired|pump|workout|session|gains|beats?|playlist)\b|"
    r"\b(?:flu|influenza|covid(?:[- ]?19)?)\s+(?:shot|jab|vaccine|vaccination|booster|season|test)\b|"
    r"\b(?:son|daughter|kid|child|baby|wife|husband|mom|mum|mother|dad|father|brother|sister|friend|partner|roommate|colleague|dog|cat)(?:'?s)?\s+(?:(?:has|had|is|was|got|caught)\s+)?(?:\w+\s+){0,2}?(?:fever|temperature|flu|covid|cold|cough(?:ing|s)?|sore throat|sick|ill|unwell)\b|"
    r"\b(?:fever|flu|covid(?:[- ]?19)?|cold|cough|sick|ill)\b\s+(?:\w+\s+){0,2}?(?:last\s+(?:month|year|summer|winter|spring|autumn)|(?:months?|years?)\s+ago)\b",
    re.I,
)
_ILL = re.compile(
    r"\bcold\s*(?:and|with|&|,)?\s*(?:a\s+)?(?:(?:bad|dry|wet|slight)\s+)?cough(?:ing)?\b|\bcough(?:ing)?\s*(?:and|with|&|,)\s*(?:a\s+)?(?:(?:bad|slight)\s+)?cold\b|"
    r"\b(?:have|having|has|got|caught|with)\s+(?:an?\s+|this\s+)?(?:(?:bad|heavy|terrible|slight|dry|wet|constant)\s+)?cough\b(?!\s+(?:syrup|drops?|medicine)\b)|\bcoughing\b|\bbad\s+cough\b|\b(?:sore|infected)\s+throat\b|\b(?:throat|chest)\s+infection\b|\bbukhaa?r\b|"
    r"\b(?:have|having)\s+(?:(?:bad|severe|slight)\s+)?cold\b(?=\s*(?:$|[.,!?;]|(?:today|since|now|from|can|should|so|but)\b|(?:and|with|&)\s+(?:an?\s+)?(?:\w+\s+)?(?:headache|sneezing|throat|nose|weakness)\b))|"
    r"\bfever(?:s|ish)?\b|\bfevar\b|"
    r"\b(?:have|having|has|got|running|run)\s+(?:a\s+)?(?:slight\s+|mild\s+|low\s+|high\s+)?temperature\b|\bmy\s+(?:body\s+)?temperature\b|"
    r"\b(?:flu|influenza|covid(?:[- ]?19)?|dengue|malaria|typhoid)\b|\bdiarrh?oea\b|\bloose motions?\b|\bfood poisoning\b|\bstomach (?:bug|flu|infection)\b|"
    r"\b(?:have|having|got|caught|with)\s+a\s+(?:bad\s+|heavy\s+|terrible\s+|slight\s+|common\s+)?cold\b(?!\s+(?:showers?|drinks?|brew|coffee|water|baths?|beer|lunch|meal|salad|packs?|plunge|room|gym|garage|one)\b)|\bcaught (?:a )?cold\b|"
    r"\b(?:i'?m|am|feel|feeling|felt|fell|been|being|got|while|when)\s+(?:(?:so|very|really|quite|a bit|bit|a little|too|still|kind of|i'?m|i am)\s+)?(?:sick|ill|unwell)\b|"
    r"\b(?:not|don'?t|do not)\s+feel(?:ing)?\s+(?:very\s+|so\s+|too\s+)?well\b",
    re.I,
)
_DIZZY = re.compile(r"\bdiz+[iy]\w*|\blight[- ]?headed\w*|\bgiddy\b|\bgiddiness\b|\bvertigo\b|\b(?:room|head)\b.{0,12}\bspinning\b|\bnause\w*|\bvomit\w*|\bblurr(?:y|ed) vision\b", re.I)
# The second half is an injury told without the word pain; "Russian twists", "twisted crunches" and "pulled my knee to my chest" are exercise
_PAIN = re.compile(
    r"\bpain(?:s|ful|ing|ed)?\b|\bhurts?\b|\bhurting\b|\binjur(?:y|ed|ies)\b|\bsprain\w*|\bstrained\b|\bswollen\b|\bswelling\b|\bnumb(?:ness)?\b|\btingling\b|"
    r"\b(?:knee|back|shoulder|wrist|elbow|ankle|hip|neck|head|joint|stomach)s?\s+(?:is\s+|are\s+)?ach(?:e|es|ing)\b|\b(?:head|back|stomach)aches?\b|\bpaning\b|\bpainning\b|\bpainfull\b|"
    r"\b(?:twisted|sprained|strained|tweaked|wrenched|jammed|hyperextended|bruised|fractured|dislocated|broke|tore)\s+(?:my|an?|the|one|both)\s+(?:(?:left|right|lower|upper|inner|outer)\s+)?(?:ankle|knee|foot|leg|wrist|elbow|shoulder|neck|back|hip|finger|thumb|toe|arm|hand|hamstring|calf|groin|quad|thigh|shin|rib|achilles)\b(?![\s-]+(?:raises?|crunch(?:es)?|push|pull|lunges?|tucks?|drives?|curls?|touch(?:es)?|taps?|planks?|extensions?|rotations?|press(?:es)?|squats?|rows?|dips?|stretch(?:es)?|circles?|days?|workouts?|sessions?|exercises?|routine|form|plan|records?|pr|pb|machine)\b)|"
    r"\bpulled\s+(?:my|an?|the)\s+(?:(?:left|right|lower|upper|inner|outer)\s+)?(?:ankle|knee|foot|leg|wrist|elbow|shoulder|neck|back|hip|finger|thumb|toe|arm|hand|hamstring|calf|groin|quad|thigh|shin|rib|achilles)\b(?![\s-]+(?:raises?|crunch(?:es)?|push|pull|lunges?|tucks?|drives?|curls?|touch(?:es)?|taps?|planks?|extensions?|rotations?|press(?:es)?|squats?|rows?|dips?|stretch(?:es)?|circles?|days?|workouts?|sessions?|exercises?|routine|form|plan|records?|pr|pb|machine)\b)(?!\s+(?:up|down|back|straight|tight|together|forwards?|backwards?|towards?|to|into|across|away|apart|of|blades?|flat)\b)|"
    r"\b(?:sprained|broken|fractured|dislocated|torn|bruised|injured)\s+(?:(?:left|right|lower|upper|inner|outer)\s+)?(?:ankle|knee|foot|leg|wrist|elbow|shoulder|neck|back|hip|finger|thumb|toe|arm|hand|hamstring|calf|groin|quad|thigh|shin|rib|achilles)\b(?![\s-]+(?:raises?|crunch(?:es)?|push|pull|lunges?|tucks?|drives?|curls?|touch(?:es)?|taps?|planks?|extensions?|rotations?|press(?:es)?|squats?|rows?|dips?|stretch(?:es)?|circles?|days?|workouts?|sessions?|exercises?|routine|form|plan|records?|pr|pb|machine)\b)|"
    r"\b(?:twisted|pulled|twist my|twist the)\s+(?:(?:left|right|lower|upper|inner|outer)\s+)?(?:ankle|knee|foot|wrist|hamstring|calf|groin)\b(?![\s-]+(?:raises?|crunch(?:es)?|push|pull|lunges?|tucks?|drives?|curls?|touch(?:es)?|taps?|planks?|extensions?|rotations?|press(?:es)?|squats?|rows?|dips?|stretch(?:es)?|circles?|days?|workouts?|sessions?|exercises?|routine|form|plan|records?|pr|pb|machine)\b)(?!\s+(?:up|down|back|straight|tight|together|forwards?|backwards?|towards?|to|into|across|away|apart|of|blades?|flat)\b)|"
    r"\b(?:rolled|turned)\s+(?:(?:my|an|the|one)\s+)?(?:(?:left|right)\s+)?ankle\b(?!\s+(?:around|out|in\s+(?:\w+\s+)?circles)\b)|"
    r"\b(?:ankle|knee|foot|leg|wrist|elbow|shoulder|neck|back|hip|finger|thumb|toe|arm|hand|hamstring|calf|groin|quad|thigh|shin|rib|achilles)\s+(?:(?:is|was|got|has|been|just|badly|slightly)\s+){0,3}(?:twisted|torn|broken|fractured|dislocated|bruised|buckled|gave\s+(?:way|out)|swelled)\b(?![\s-]+(?:raises?|crunch(?:es)?|push|pull|lunges?|tucks?|drives?|curls?|touch(?:es)?|taps?|planks?|extensions?|rotations?|press(?:es)?|squats?|rows?|dips?|stretch(?:es)?|circles?|days?|workouts?|sessions?|exercises?|routine|form|plan|records?|pr|pb|machine)\b)|"
    r"\b(?:hamstring|calf|groin|quad|muscles?)\s+(?:(?:is|are|was|got|has|been)\s+){0,2}(?:pulled|torn)\b|"
    r"\b(?:pulled|tore|torn|strained|ruptured|overstretched)\s+(?:(?:an?|my|the|some)\s+)?(?:(?:left|right|lower|upper|inner|back|leg|calf|thigh|neck|shoulder|chest|arm|groin|stomach|hip|side)\s+){0,2}(?:muscles?|ligaments?|tendons?|meniscus|acl|mcl|rotator cuff)\b|"
    r"\b(?:muscle|ligament|tendon)\s+(?:pull|tear|strain|sprain)\b(?![\s-]*(?:ups?|downs?|days?|workouts?|sessions?|exercises?|routine)\b)|"
    r"\b(?:ankle|knee|foot|leg|wrist|elbow|shoulder|neck|back|hip|finger|thumb|toe|arm|hand|hamstring|calf|groin|quad|thigh|shin|rib|achilles)\s+(?:strain|tear)\b|"
    r"\b(?:have|had|got|with)\s+(?:an?\s+)?(?:ankle|knee|foot|leg)\s+twist\b|\bpulled\s+something\s+in\s+my\b|\bthrew\s+(?:out\s+my\s+back|my\s+back\s+out)\b|\bslipped\s+dis[ck]\b|\blimping\b|\bconcussion\b|"
    r"\b(?:hit|banged|bumped|smashed|stubbed)\s+my\s+(?:(?:left|right)\s+)?(?:head|knee|elbow|ankle|shin|toe|foot|finger|wrist)\b(?![\s-]+(?:raises?|crunch(?:es)?|push|pull|lunges?|tucks?|drives?|curls?|touch(?:es)?|taps?|planks?|extensions?|rotations?|press(?:es)?|squats?|rows?|dips?|stretch(?:es)?|circles?|days?|workouts?|sessions?|exercises?|routine|form|plan|records?|pr|pb|machine)\b)|\bfell\s+(?:hard\s+|badly\s+)?(?:on|onto)\s+my\b|\b(?:can'?t|cannot|can not)\s+(?:put|bear)\s+(?:any\s+)?weight\s+on\b",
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
