# MathPrac

Arithmetic practice for children aged 3 and 4. The layout is for an iPad, in portrait and landscape: large plates of fruit, large numerals, and large buttons. A laptop is for trying the app and for a parent to set the name, age, and starting level. A phone still runs it.

The iPad says, and shows, “Hello there. What is your name?”

Play it at [rajasrinivasan.github.io/mathPrac](https://rajasrinivasan.github.io/mathPrac/) after the Pages workflow has run. In the repository settings, **Pages → Build and deployment → Source must be GitHub Actions**, not “Deploy from a branch”.

## Start

A big microphone records the child with `MediaRecorder` and stores that clip in IndexedDB. If the browser can turn speech into text, the name is filled in as well. The grown-up card is always there: type a name, enter an age (2–8, the app is aimed at 3 and 4), choose a level from 1 to 5, and pick an English voice. A parent can also turn on “Write answers with Pencil (levels 3–5)”. The house button opens those settings during a game and Back returns to the same question. Premium or Enhanced voices such as Ava or Zoe are preferred when the iPad has them. The profile is kept in `localStorage`.

Saying the name needs a microphone. Typing it does not. Speech-to-text is hidden when the browser does not offer it, which includes some iOS Home Screen installs.

## Practice

Every question is read with `speechSynthesis`. The speaker button says it again. The child can answer out loud (“three” or “3”) when speech recognition exists. Big number buttons are on the screen, so a missing recognizer does not block play. When a parent turns on Pencil answers, levels 3–5 replace those buttons with a handwriting pad. The pad takes Apple Pencil or a finger, ignores a palm while the pencil is down, and never opens the on-screen keyboard. Digits are read on the device. A clear mark is shown as “I see 7” and then judged. An unclear mark asks the child to write it again and is not counted wrong. The microphone still works beside the pad.

A wrong answer stays put. The app says something gentle and the child tries the same question again. Stars, confetti, and a short spoken cheer mark correct answers. The recording of the child’s name waits until they finish a level.

A small star on the play screen counts correct answers for the session, and a coral badge counts the ones at the current level. Three correct answers in a row finishes that level. The app says “Good job”, waits until that finishes, then plays the child’s own name recording. After a short quiet moment a large star button moves up one level. It does not happen by itself. Level 5 ends after 12 correct answers. The finish screen says “Great job”, plays the name recording the same way, waits, then says how many problems were solved and throws confetti. Play again clears those counts. Other cheers are followed by a short pause before the next question.

## Levels

| Level | What it asks |
| --- | --- |
| 1 | Addition only. Both numbers are 1–5, and higher numbers show up more often than 1. |
| 2 | Addition only. Both numbers are 1–10, so the sum is at most 20. |
| 3 | About 3 in 10 questions are addition of two numbers from 0 to 10 (sums up to 20). The rest are subtraction that stays at least 1. |
| 4 | Three numbers added, each from 0 to 10. A zero addend shows up on some of them. |
| 5 | Addition and subtraction, about half each. Subtraction can reach 0 and never goes negative. Addition uses numbers from 0 to 10. |

Problems alternate between numerals and plates of fruit and vegetables, including across a level change. A subtraction picture shows the pieces that go away crossed out and sliding off the plate. Answers are dealt from a shuffled bag so the same total does not come up twice in a row, and levels 2–5 lean toward numbers near 10.

## Layout

The installed app uses `viewport-fit=cover`, safe-area insets, and `100dvh` / `100svh`, so the status bar and the home indicator do not cover the buttons. Portrait keeps the question above the buttons. Landscape puts the question on the left and the buttons on the right. On a wide laptop the start screen is the greeting beside the grown-up card.

## Develop

```bash
npm install
npm test
npm run dev
```

The dev server uses base path `/mathPrac/`, so open `http://localhost:5173/mathPrac/`. `npm run build` typechecks and writes `dist/`. `npm test` checks each level’s rules, the spoken questions, and parsing of number words.

`?sample=numbers`, `?sample=pictures`, and `?sample=takeaway` open a fixed level 1 question, which is handy for screenshots.

GitHub Actions runs the tests and the build on pull requests. Pushes to `main` also deploy with `actions/upload-pages-artifact` and `actions/deploy-pages`. The service worker uses `skipWaiting` and `clientsClaim`, a versioned cache (`mathprac-v8`), and checks for an update when the app comes back to the foreground. The grown-up card has an Update app button that checks for a new build and, when there is one, clears only this app’s Cache Storage before reloading. Saved names, stars, the voice, and the Pencil switch stay in `localStorage` and IndexedDB.
