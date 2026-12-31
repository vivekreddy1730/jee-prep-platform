/** One line of encouragement per day (rotates by date). Written for this app. */
export const QUOTES = [
  "Small steps every day beat big steps once in a while.",
  "Every question you get wrong today is one you will get right in the exam.",
  "Discipline is choosing what you want most over what you want now.",
  "The syllabus is finite. Your effort today makes it smaller.",
  "Accuracy first, speed next. Speed comes from practice, accuracy comes from care.",
  "You don't have to be perfect. You have to be consistent.",
  "One chapter at a time. One question at a time. That is how ranks are built.",
  "Revise today so you don't have to re-learn tomorrow.",
  "Mistakes are data. Read them, fix them, move on.",
  "The best time to solve the hardest problem is when you are fresh. Start with it.",
  "Progress, not perfection. Look how far you have already come.",
  "Your future college is built in the hours nobody sees.",
  "Calm mind, clear steps, correct answer.",
  "Strong basics make tough questions easy.",
  "Today's streak is tomorrow's confidence.",
  "Every expert was once a beginner who didn't quit.",
  "Read the question twice. Solve it once.",
  "Hard work compounds. Keep showing up.",
  "Focus on the next 25 minutes. Then the next.",
  "You are preparing for a test, but you are building a mind.",
  "When it feels difficult, you are learning something worth knowing.",
  "Write it down, check it once, then trust it.",
  "Be proud of today's effort, whatever the score.",
  "Energy goes where attention flows. Put it on the timetable.",
  "A clean error notebook is the best revision book you will ever own.",
  "Believe in the plan. Follow the plan. Improve the plan.",
  "Rest is part of training. Sleep on time.",
  "The marks you leave unattempted are the easiest marks to win back.",
  "Ask 'why' until the concept is yours.",
  "JEE rewards the steady, not the stressed. Breathe and continue.",
];

export function quoteFor(date: string): string {
  const n = Number(date.replace(/-/g, ""));
  return QUOTES[n % QUOTES.length];
}
