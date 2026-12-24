"""Warning signs get a fixed answer, and built-in answers say that no AI is answering.
Run from ai_services/: python -m unittest discover tests"""
import asyncio
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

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
