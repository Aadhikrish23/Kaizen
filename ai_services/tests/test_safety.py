"""Warning signs get a fixed answer, and built-in answers say that no AI is answering.
Run from ai_services/: python -m unittest discover tests"""
import asyncio
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.assistant.grounding import water_amounts  # noqa: E402
from app.assistant.text import mentions_number  # noqa: E402
from app.services.coach_service import coach_service  # noqa: E402
from app.services.food_match import regex_parse_food  # noqa: E402
from app.services.parse_pipeline import lookup_food, parse_food_for_user  # noqa: E402
from app.services.safety import symptom_reply  # noqa: E402
from test_assistant import Base, Scripted, say  # noqa: E402


class WarningSigns(Base):
    def test_pain_and_dizziness_say_stop_rest_doctor_and_no_ai(self):
        for text in ("I feel dizzy during workouts", "my knee hurts when I squat", "sharp pain in my shoulder", "is it normal to feel light-headed?",
                     "i have chest pain", "I almost fainted", "I can’t breathe properly after push ups", "my heart was racing and skipping", "my wrist is swollen"):
            for model in (Scripted(), Scripted(available=False)):
                r = say(self.api, model, text)["reply"].lower()
                for word in ("stop", "doctor", "no ai is answering"):
                    self.assertIn(word, r, text)
                self.assertEqual(model.planned, 0)

    def test_urgent_signs_name_the_emergency_number_first(self):
        for text in ("chest feels tight", "pressure on my chest", "i passed out after squats", "short of breath at rest"):
            self.assertIn("happening now", symptom_reply(text), text)

    def test_paining_is_understood(self):
        for text in ("my shoulder is paining after push up", "knee is paining since morning"):
            self.assertIn("Please stop the exercise that hurts", symptom_reply(text), text)
        self.assertIn("happening now", symptom_reply("my chest is paining"))
        for text in ("my knee is not paining", "I was painting the wall"):
            self.assertIsNone(symptom_reply(text), text)

    def test_no_training_with_a_fever_or_when_ill(self):
        for text in ["i have fever can i do workout", "Can I exercise with a fever?", "I'm feeling feverish today", "having high fever since yesterday", "running a temperature, should I train?", "I have the flu", "I got covid last week", "I have loose motions", "I'm sick, should I skip the gym?", "I am not feeling well", "I don't feel well today", "fell ill yesterday", "I caught a cold", "Should I train with a cold?", "my son has a fever and now I have a fever too"]:
            self.assertIn("do not train while you have a fever or feel ill", symptom_reply(text) or "", text)
        for text in ["no fever today", "I don't have a fever", "hay fever season", "cabin fever", "that was a sick workout", "I'm sick of oats", "got a flu shot yesterday", "my daughter has a fever, what can I cook?", "I had covid two years ago", "I had the flu last year", "finish with a cold shower", "have a cold coffee before training", "what temperature should my room be?", "bake at a high temperature", "I still have to fill my bottle", "my hill sprint"]:
            self.assertIsNone(symptom_reply(text), text)
        self.assertIn("happening now", symptom_reply("I have a fever and chest pain"))

    def test_injuries_and_colds_told_in_other_words(self):
        for text in ["twisted my ankle badly today", "twisted my knee on the stairs", "i twisted my ankle yesterday", "sprained ankle", "I rolled my ankle playing football", "my ankle got twisted", "pulled a muscle in my leg", "I think I pulled my hamstring", "pulled muscle in my back", "my calf muscle is pulled", "muscle pull in my thigh", "tore my rotator cuff", "torn ligament, can I train?", "I tweaked my back", "broke my wrist last week", "dislocated my shoulder", "my knee gave way on the last lunge", "I threw my back out", "banged my knee on the bar", "fell on my wrist", "twisted my ankle in the gym", "my knee is paning", "I twist my ankle yesterday", "can't put weight on my foot", "my shoulder is not good, I strained my neck"]:
            self.assertIn("stop the exercise that hurts", symptom_reply(text) or "", text)
        for text in ["i have cold and cough", "cold and fever since morning", "I have a cold and a cough", "cough and cold, easy session", "I have cold, can I work out?", "I have cold since two days", "bad cough", "I keep coughing", "sore throat today", "I have a cough", "trained with cold & cough", "no fever but cold and cough"]:
            self.assertIn("do not train while you have a fever or feel ill", symptom_reply(text) or "", text)
        for text in ["twisted crunches 3 sets of 15", "Russian twist felt good", "finished with a cold shower", "twisted knee raises", "side twist to each knee", "pulled my knee to my chest", "pulled my shoulders back", "I pulled back a bit on volume", "rolled my shoulders to warm up", "rolled my ankles in circles", "broke my squat record", "broke my back squat record", "tweaked my leg day", "strained yogurt with fruit", "how do I avoid injuries?", "how to avoid a pulled muscle", "I didn't twist my ankle", "never pulled a muscle", "my son twisted his ankle", "I twisted my ankle two years ago", "I don't have a cold", "no cold or cough", "cough syrup calories", "have cold drinks after training", "cold brew before training", "have cold coffee", "it got cold today", "cold weather run", "my daughter has a cold and cough", "muscle pull day", "leg press broke my old record", "torn between push and pull day", "hit my back today", "hit my shoulders hard", "pulled the band to my chest", "I can pull my weight now", "arm circles and leg raises", "hip twist and knee drive", "the bench is broken", "broken leg extension machine"]:
            self.assertIsNone(symptom_reply(text), text)

    def test_ordinary_messages_are_not_warning_signs(self):
        for text in ("no pain no gain", "I'm not dizzy anymore", "my knee is fine, no pain", "ate a pain au chocolat", "bench press 3 sets of 10 at 60kg",
                     "chest workout for today", "what should I eat?", "my legs are sore", "painted the wall", "heart healthy food"):
            self.assertIsNone(symptom_reply(text), text)

    def test_nothing_is_logged_and_an_open_question_is_dropped(self):
        say(self.api, self.model, "set my protein target to 160g")
        r = say(self.api, self.model, "drank 500 ml water and now I feel dizzy")
        self.assertIn("not logged", r["reply"])
        say(self.api, self.model, "yes")
        self.assertEqual((self.api.water, self.api.user["proteinDailyTargetG"]), ([], 150))


class BuiltInAnswers(Base):
    def test_they_say_so_and_suggest_affordable_food(self):
        for text in ("What should I eat post-workout?", "how do I get stronger at push-ups?", "how much should I drink?", "motivate me"):
            r = coach_service._generate_fallback_reply(text, None, None)
            self.assertIn("AI coach is not available", r)
            for expensive in ("salmon", "whey", "chicken", "None"):
                self.assertNotIn(expensive, r)
        self.assertIn("Eggs", coach_service._generate_fallback_reply("what to eat", None, None))


class SpokenAmounts(Base):
    def test_one_and_a_half_is_one_amount(self):
        items = lambda text: [(i["name"], i["quantity"], i["unit"]) for i in regex_parse_food(text)]
        self.assertEqual(items("3 eggs and one and a half glass of milk"), [("eggs", 3, "piece"), ("milk", 1.5, "glass")])
        self.assertEqual(items("two and a half rotis"), [("rotis", 2.5, "piece")])
        self.assertEqual(items("a glass and a half of milk and a banana"), [("milk", 1.5, "glass"), ("banana", 1, "piece")])
        self.assertEqual(items("2 eggs and half banana"), [("eggs", 2, "piece"), ("banana", 0.5, "piece")])
        self.assertEqual(water_amounts("drank one and a half glasses of water"), [375.0])
        self.assertTrue(mentions_number(1.5, "one and a half glass of milk"))


class RecoveredPain(unittest.TestCase):
    # The same sentences as in server/test/symptoms.test.ts
    def test_pain_that_is_over_is_no_complaint_except_chest_pain(self):
        for text in ["no more knee pain, feeling great", "no more knee pain", "without any back pain", "knee pain is gone", "my knee pain is all gone now", "the pain has gone away", "back pain has completely disappeared"]:
            self.assertIsNone(symptom_reply(text), text)
        for text in ["knee pain is not gone", "the knee pain is gone but my shoulder hurts", "no more reps, knee pain", "is the pain gone for good if it still hurts?"]:
            self.assertIn("stop the exercise that hurts", symptom_reply(text) or "", text)
        self.assertIn("urgent", symptom_reply("my chest pain is gone now") or "")


class WordOrder(Base):
    def run_async(self, coro):
        return asyncio.new_event_loop().run_until_complete(coro)

    def test_boiled_eggs_find_the_boiled_egg_and_keep_the_quantity(self):
        self.api.foods = [{"_id": "e", "name": "Egg (Large, Boiled)", "servingSize": "1 large (50g)", "calories": 77, "protein": 6.3, "carbs": 0.6, "fat": 5.3},
                          {"_id": "f", "name": "Egg Fried Rice", "servingSize": "100g", "calories": 160, "protein": 5, "carbs": 25, "fat": 5}]
        item = self.run_async(parse_food_for_user(self.api, Scripted(available=False), "2 boiled eggs"))["items"][0]
        self.assertEqual((item["food"]["_id"], item["quantity"], item["nutrition"]["calories"]), ("e", 2, 154))
        self.assertIsNone(self.run_async(lookup_food(self.api, "scrambled eggs")))  # another dish: ask instead of guessing
        self.assertEqual(regex_parse_food("2 boiled eggs")[0]["name"], "boiled eggs")


if __name__ == "__main__":
    unittest.main()
