from typing import Optional, List, Dict
from ..schemas.coach import (
    UserProfileContext,
    DailyMetricsContext,
    ChatMessage,
    CoachChatResponse,
    InsightResponse
)
from .llm import get_provider
from .safety import symptom_reply

NO_AI = "The AI coach is not available right now, so this is a built-in answer, not advice made for you.\n\n"


class CoachService:
    def build_system_prompt(
        self,
        profile: Optional[UserProfileContext],
        metrics: Optional[DailyMetricsContext]
    ) -> str:
        prompt_parts = [
            "You are Kaizen AI Coach, an expert fitness, nutrition, and lifestyle mentor.",
            "Your philosophy is 'Kaizen' -- continuous, steady, 1% daily improvement without burnout.",
            "Communication Style:",
            "- Be concise, positive, motivating, and strictly evidence-based.",
            "- Use clean formatting with short bullet points when recommending food or workout cues.",
            "- Focus on actionable everyday habit changes. Do not diagnose or give medical advice.",
            "- If the user mentions pain, dizziness, fainting or feeling unwell: tell them to stop, rest, and see a doctor if it continues.",
            "- Never encourage losing weight or eating less to someone whose BMI is under 18.5 or who is under 18.",
            "- Suggest affordable food and exercises without equipment unless the user says they have more.",
            "- Always tailor your answers directly to the user's logged data, goals, and targets below."
        ]

        # User Profile Injection
        if profile:
            user_info = ["\n[USER PROFILE]"]
            if profile.name:
                user_info.append(f"- Name: {profile.name}")
            if profile.currentWeightKg:
                user_info.append(f"- Current Weight: {profile.currentWeightKg} kg")
            if profile.heightCm:
                user_info.append(f"- Height: {profile.heightCm} cm")
            if profile.goal:
                user_info.append(f"- Goal: {profile.goal}")
            if profile.activityLevel:
                user_info.append(f"- Activity Level: {profile.activityLevel}")
            user_info.append(f"- Daily Targets: {profile.calorieDailyTarget or 2000} kcal, {profile.proteinDailyTargetG or 150}g protein, {profile.waterDailyTargetMl or 2500}ml water")
            prompt_parts.append("\n".join(user_info))

        # Daily Progress Injection
        if metrics:
            metric_info = ["\n[TODAY'S LOGGED STATS]"]
            metric_info.append(f"- Calories: {metrics.totalCalories or 0} kcal consumed ({metrics.remainingCalories or 0} kcal remaining)")
            metric_info.append(f"- Protein: {metrics.totalProteinG or 0}g logged ({metrics.remainingProteinG or 0}g remaining)")
            metric_info.append(f"- Water Intake: {metrics.waterMl or 0} ml logged ({metrics.remainingWaterMl or 0} ml to target)")
            metric_info.append(f"- Workouts: {metrics.workoutsLogged or 0} sessions ({metrics.totalVolumeKg or 0} kg session volume)")
            prompt_parts.append("\n".join(metric_info))

        prompt_parts.append(
            "\nWhen the user asks questions about what to eat, exercises, or hydration, refer directly to their remaining calories/protein/water."
        )

        return "\n\n".join(prompt_parts)

    def _generate_fallback_reply(
        self,
        message: str,
        profile: Optional[UserProfileContext],
        metrics: Optional[DailyMetricsContext]
    ) -> str:
        """Built-in answer, clearly marked as such, used when the local LLM is starting up or unreachable."""
        msg_lower = message.lower()

        # The numbers are only quoted when they are known
        rem_cal = metrics.remainingCalories if metrics else None
        rem_pro = metrics.remainingProteinG if metrics else None

        # Nutrition / Diet / Food / Calories
        if any(w in msg_lower for w in ["eat", "food", "recipe", "protein", "calorie", "meal", "dinner", "lunch", "breakfast", "diet", "nutrition"]):
            left = f"You have about {rem_cal} kcal and {rem_pro} g protein left for today. " if rem_cal is not None and rem_pro is not None else ""
            return (
                f"{NO_AI}{left}Simple, low-cost meals with protein:\n\n"
                f"- **Lentils or beans with rice or flatbread**, with any vegetable you have.\n"
                f"- **Eggs** (boiled or scrambled) with bread or potatoes; tofu or chickpeas work without eggs.\n"
                f"- **Oats with milk or yogurt**, a banana and a spoon of peanut butter or a handful of peanuts.\n\n"
                f"Leave out anything you are allergic to."
            )

        # Workouts / Exercises / Training
        if any(w in msg_lower for w in ["workout", "exercise", "lift", "gym", "squat", "bench", "deadlift", "training", "push-up", "pushup", "push up", "plank", "stronger", "muscle"]):
            return (
                f"{NO_AI}General rules that work with or without equipment:\n\n"
                f"- Move slowly on the way down and stop a set when you could still do one or two clean repetitions.\n"
                f"- When you manage every set of an exercise, do a little more next time; when you do not, do a little less or take an easier version. "
                f"The Workout page suggests this for bodyweight exercises after you save.\n"
                f"- Rest a day between sessions for the same muscles. Stop if something hurts."
            )

        # Hydration
        if any(w in msg_lower for w in ["water", "hydrate", "hydration", "drink"]):
            rem_water = metrics.remainingWaterMl if metrics else None
            left = f"You have about {rem_water} ml left to your water target today. " if rem_water is not None else ""
            return f"{NO_AI}{left}Drink in small amounts over the day, and more when it is hot or after training."

        # General coaching
        return (
            f"{NO_AI}I can still log food, water, weight, sleep and workouts from simple sentences, and tell you what is left for today. "
            f"Say \"help\" for examples."
        )

    async def chat(
        self,
        message: str,
        history: Optional[List[ChatMessage]] = None,
        profile: Optional[UserProfileContext] = None,
        metrics: Optional[DailyMetricsContext] = None,
        timeout: Optional[float] = None
    ) -> CoachChatResponse:
        warning = symptom_reply(message)
        if warning:
            return CoachChatResponse(reply=warning, model_used="rules", context_applied=False, source="safety")

        system_prompt = self.build_system_prompt(profile, metrics)
        
        messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
        
        if history:
            for h in history[-8:]:  # keep last 8 turns for context window efficiency
                messages.append({"role": h.role, "content": h.content})

        messages.append({"role": "user", "content": message})

        # Send to the configured LLM provider chain (nvidia / ollama / openai / anthropic)
        provider = get_provider()
        result = await provider.chat_with_meta(messages, timeout=timeout)

        if result:
            return CoachChatResponse(
                reply=result.text,
                model_used=result.model,
                context_applied=True,
                source=result.provider
            )

        # Fallback if the provider is loading, misconfigured or unreachable
        fallback_reply = self._generate_fallback_reply(message, profile, metrics)
        return CoachChatResponse(
            reply=fallback_reply,
            model_used="heuristic-coach",
            context_applied=True,
            source="fallback"
        )

    async def get_insight(
        self,
        profile: Optional[UserProfileContext],
        metrics: Optional[DailyMetricsContext]
    ) -> InsightResponse:
        system_prompt = (
            "You are Kaizen AI Coach. Provide a single, punchy, 1-2 sentence motivating insight or tip "
            "based on the user's progress. No filler, no conversational greeting, just the direct tip."
        )
        user_prompt = "Give me today's 1-sentence health insight."
        if metrics:
            user_prompt += f" Logged today: {metrics.totalCalories} kcal, {metrics.totalProteinG}g protein, {metrics.waterMl}ml water."

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ]

        provider = get_provider()
        result = await provider.chat_with_meta(messages, temperature=0.7, timeout=12.0)
        if result:
            return InsightResponse(insight=result.text.strip('\"'), category="daily", model_used=result.model)

        # Heuristic Insight
        if metrics and metrics.remainingCalories and metrics.remainingCalories > 0:
            insight = f"You have {metrics.remainingCalories} kcal and {metrics.remainingProteinG or 30}g protein left today. Lentils, beans, eggs, milk or yogurt are simple ways to get more protein."
        else:
            insight = "Consistent daily hydration and 7-8 hours of sleep help you recover from training."

        return InsightResponse(insight=insight, category="daily", model_used="heuristic-coach")

coach_service = CoachService()
