Balance app

**A low-stimulation weekly planner that adapts my workload to the energy I actually have that day, not to the energy a productivity app assumes I have.**

I designed it, drew the logo, and built it for my own use. It runs on my Android phone as an APK. It is a working prototype that is still being developed and audited. This README describes both what the app does today and what I found when I checked the code against my design.

[Web preview](https://danieladavalosifuaslp-cpu.github.io/Balance-app/) (the phone build behaves slightly differently)

<p>
  <img src="capturas/1.jpeg" width="190" alt="Welcome screen with the Balance logo">
  <img src="capturas/2.jpeg" width="190" alt="Weekly planning screen">
  <img src="capturas/5.jpeg" width="190" alt="My Cycle screen with phase and mood">
  <img src="capturas/7.jpeg" width="190" alt="Next-day planner screen">
</p>

---

## Why I built it

I am in the final year of a PhD in materials physics. My energy is not the same every day. Part of that is my menstrual cycle, and part is everything else. Productivity apps assume constant capacity. Cycle-tracking apps predict how you *should* feel from a calendar that assumes a regular cycle. Mine is irregular.

I wanted a tool that lets me stay productive without burning out. It plans around how I actually report feeling, and it does not ask me to spend more time on my phone to use it.

## Design decisions

**1. Measure instead of infer.** After each task, the app asks one question: how much energy is left (low / medium / high). That one tap is the main data point. The cycle phase is one input. It does not decide everything.

**2. For irregular cycles, mood over calendar.** When the cycle is irregular, the phase estimate is unreliable. My design is to use what the user can perceive directly, her mood, as the main signal instead. *This is not implemented yet. See "Audit findings".*

**3. Five categories by cognitive demand.** Deep Work, Admin / Routine, Creative / Recreative, Social / Rest, Sports & Movement. A balanced week needs all five. Rest, social and recreational time are not leftovers: they are what makes deep work sustainable.

**4. Fixed vs. flexible.** Each activity is marked FIXED (meetings, commitments) or FLEX. Only FLEX activities may be adjusted to the predicted energy.

**5. Anti-screen-addiction by design.** Graphite on a paper-toned background, a minimal layout, mood icons that stay grey until selected, no streaks, no badges, and no notifications. The goal is to open it, log, and close it.

**6. Private by default.** All data lives in the phone's local storage. Nothing is sent anywhere.

## What it does today

 Screen; What it does;

 Profile: Name, and whether the cycle is regular. If it is not, an optional diagnosis (e.g. PCOS). 
 Weekly planning: Choose your work days and add activities from the task bank, each with a time and a FIXED/FLEX tag.  
 Task completion: Tick an activity as done. The app asks for your remaining energy (1–3) and stores it with the task, duration, cycle   phase and mood. 
 My cycle: Log a period (start and optional end date), or set the phase manually. Log today's mood (angry, sad, serious, happy). 
 Task bank: Create reusable activity types in the five categories. 
 Next-day planner: Suggests tomorrow's schedule (see below) and can apply it to the agenda with one tap. 

How the next-day suggestion works

It is a **rule-based recommender**, not a statistical model:

1. It starts from a weekday template.
2. It looks up past entries with the same cycle phase **and** the same mood, and averages the energy left.
3. If that average is low (< 1.5), FLEX activities become recovery. If it is high (> 2.5), they become a demanding session. FIXED activities never change.
4. For a PCOS profile, two override rules let real-time mood and energy contradict the phase-based expectation.
5. If a task has repeatedly left me at low energy in this phase, it suggests a time limit for it.

The app interface currently labels this module "B-IA / ANOVA". That label overstates it: no ANOVA or machine learning is performed. It is being renamed.

Audit findings

I am auditing the code line by line against my design. So far:

- **The regular/irregular choice is stored but never used.** It has no effect on the suggestion. Only a typed PCOS diagnosis changes the logic.
- **The estimated-energy text depends only on the cycle phase.** This contradicts decision 2 above. The planner also refuses to run without a phase, even for irregular cycles.
- **Task duration is wrong for long gaps.** Duration is calculated as the time until the next scheduled activity. A 09:00 task followed by a 17:00 one is logged as 8 hours, so the app suggested a "470-minute limit" for a draining task (last screenshot above).
- **The weekly targets on the home screen are hard-coded.** They do not reflect any data.
- **The weekday templates are hard-coded**, and they contain my old schedule.
- **The age and stress-tolerance fields in the registration form are not saved.**

## What happened when people used it

I offered it to several acquaintances. Many did not install it, and none kept using it. I used it for less than a month.

The lesson: **logging by hand costs more than motivation can sustain**, even for the person who built it and wants the data most. A second barrier was language: the interface is in English and the people I offered it to speak Spanish.

## Known limitations

- **n = 1.** Any pattern it finds describes one person.
- **Cold start.** With no history, the suggestions fall back to fixed rules. The first weeks are exactly when people decide whether to keep an app.
- **Closed-loop bias.** If I always follow the suggestions, combinations the app avoids, such as low energy with a heavy load, never get measured. The fix I plan is to store *suggested* vs. *actual* and to deviate on purpose sometimes.
- **The phase is estimated from a fixed 28-day cycle** unless it is set manually.
- **The phase descriptions** (e.g. "high energy in the follicular phase") come from sports-science reading and conversations, not from clinical sources. This app is not medical advice.
- **No export or backup yet.** Clearing the app's data erases everything.

## Roadmap

1. Export: copy all logged data as CSV, for backup and analysis in Python.
2. Better logging: timestamp, task category, and day of cycle. Fix the duration calculation.
3. Implement mood-driven estimation for irregular cycles.
4. Rename the planner honestly and soften unsourced claims in the interface.
5. Replace hard-coded targets and templates with user data.
6. A daily "three non-negotiables" card that shrinks to a minimum version on low-energy days instead of disappearing.

The longer-term question is one I can now test with my own data: **does self-reported mood predict reported energy better than the estimated cycle phase does?**

## How it is built

- Plain HTML, CSS and JavaScript. No frameworks, no dependencies, no backend.
- Data stored in the browser's `localStorage`.
- Hosted on GitHub Pages and packaged as an Android APK with WebIntoApp.

```
index.html      all screens and modals
css/style.css   visual design
js/app.js       logic: navigation, cycle, logging, next-day planner
assets/         logo and icons
capturas/       screenshots from the phone build
```

To try it, open `index.html` in a browser or use the web preview link above.

I designed the app, its behaviour and its visual identity. I wrote the code with AI assistance and I am now auditing it line by line. The commit history of this repository documents that process.

## Author

Daniela Dávalos, PhD candidate in materials physics (final year). I work with COMSOL and Python.

## License

No license has been chosen yet. All rights reserved for now.
