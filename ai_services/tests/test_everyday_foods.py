"""Meal suggestions start with cheap, common food without meat. The foods and their values are the ones in server/src/scripts/seedFoods.ts.
Run from ai_services/: python -m unittest discover tests"""
import asyncio
import os
import re
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.services.recommendations import EVERYDAY, everyday_candidate, get_meal_recommendations  # noqa: E402

SEED = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "server", "src", "scripts", "seedFoods.ts")
MEAT = ("chicken", "beef", "salmon", "whey")


def seed_foods():
    with open(SEED, encoding="utf-8") as f:
        rows = re.findall(r"name: '([^']+)', servingSize: '([^']+)', calories: ([\d.]+), protein: ([\d.]+), carbs: ([\d.]+), fat: ([\d.]+)", f.read())
    return [{"_id": str(i), "name": n, "servingSize": s, "calories": float(c), "protein": float(p), "carbs": float(cb), "fat": float(ft), "isCustom": False}
            for i, (n, s, c, p, cb, ft) in enumerate(rows)]


class Api:
    def __init__(self, left, foods=None):
        self.left, self.foods = left, seed_foods() if foods is None else foods

    async def get(self, path, params=None):
        if path == "/summary":
            return {"nutrition": {"calorieGoal": 2000, "totalCalories": 2000 - self.left, "proteinGoal": 100, "totalProtein": 40}}
        return self.foods if path == "/foods/search" else []


def suggest(left=900, limit=5, foods=None):
    return asyncio.new_event_loop().run_until_complete(get_meal_recommendations(Api(left, foods), "UTC", "2026-12-24", limit))


class EverydayFoods(unittest.TestCase):
    def test_common_food_without_meat_comes_first_and_varied(self):
        for left in (300, 900, 2000):
            picks = suggest(left)
            self.assertEqual([p.get("everyday", False) for p in picks[:3]], [True] * 3, left)
            self.assertLessEqual(sum(any(m in p["name"].lower() for m in MEAT) for p in picks), 2)
            self.assertEqual(len({EVERYDAY[p["name"].split(" (")[0].lower()][0] for p in picks[:3]}), 3)
            self.assertEqual(len({p["id"] for p in picks}), 5)
        self.assertEqual([p.get("everyday", False) for p in suggest(900, 3)], [True, True, False])

    def test_the_cheapest_staples_are_among_the_suggestions(self):
        names = [p["name"] for p in suggest(1200, 8)]
        self.assertEqual(len(names), 8)
        for staple in ("Egg", "Milk", "Banana"):
            self.assertTrue(any(n.startswith(staple) for n in names[:5]), f"{staple}: {names}")

    def test_portions_are_scaled_from_the_stored_values(self):
        by_name = {f["name"]: f for f in seed_foods()}
        lentils = everyday_candidate(by_name["Lentils (Cooked)"])
        self.assertEqual((lentils["servingLabel"], lentils["calories"], lentils["protein"]), ("1 cup cooked, 200 g", 232, 18.0))
        eggs = everyday_candidate(by_name["Egg (Large, Boiled)"])
        self.assertEqual((eggs["servingLabel"], eggs["calories"], eggs["protein"]), ("2 eggs, 100 g", 154, 12.6))
        self.assertTrue(all(any(k == f["name"].split(" (")[0].lower() for f in seed_foods()) for k in EVERYDAY))

    def test_only_the_foods_of_the_app_itself_and_never_more_than_is_left(self):
        self.assertIsNone(everyday_candidate({"_id": "x", "name": "Milk", "source": "openfoodfacts", "calories": 60, "protein": 3, "carbs": 5, "fat": 3}))
        self.assertIsNone(everyday_candidate({"_id": "x", "name": "Lentils", "servingSize": "a bowl", "calories": 60, "protein": 3, "carbs": 5, "fat": 3}))
        for p in suggest(160):
            self.assertLessEqual(p["calories"], 160)
        self.assertEqual(suggest(20), [])
        self.assertEqual([p["name"] for p in suggest(900, foods=[f for f in seed_foods() if f["name"].startswith("Salmon")])], ["Salmon (Cooked)"])


if __name__ == "__main__":
    unittest.main()
