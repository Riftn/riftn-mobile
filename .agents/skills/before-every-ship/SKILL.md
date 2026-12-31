---
name: before-every-ship
description: The clean-up and check that every visible Riftn change goes through before it ships, on the website and in the app. Use at the end of any change people can see - a page, a pop-up, a button, a word, an email, a share card - and before opening its pull request.
type: design
---

# Before every ship

Every change people can see goes through this list before its pull request opens. It is a gate: one open "no" means it is not ready. Changes nobody can see (server code, tests, tools) skip it.

## The steps

1. List what the change shows: every page, pop-up, empty state, loading state, error and confirmation it touches.
2. Take a picture of each one, before and after, on the website and in the app.
3. Hold each picture against the ten rules. Fix every miss now, not later.
4. Look again and take one more thing out. Repeat until a full look finds nothing.
5. Go through the traps.
6. Run the tests, then write one line in the pull request: "N screens looked at, M things fixed, 0 left". Name anything left on purpose, and why.

## The ten rules

1. **No coloured left or side borders** on cards, notes, quotes or rows.
2. **Delete extra text.** No intro line under a title, no second line in a row, no filler, no hint that repeats its label. A settings row is a title and its control. The small "i" is only for money, privacy, losing an account, or a name nobody could guess. If a name is unclear, change the name.
3. **One pop-up at a time.** The first closes when the second opens. Inside a drawer or a full screen pop-up there is no box, just rows with a thin line between them.
4. **Plain words.** Sentence case, short, no long dashes, no "please", "successfully", "failed to" or "invalid". No "!" in confirmations and errors. Say a thing once per screen.
5. **Critique, then delete more.** After it works, ask of every element: would anyone miss it? If not, it goes.
6. **Badges and colour only for exceptions.** The normal state shows nothing. Zero counts are hidden. Green is only for gains and success.
7. **Nothing jumps.** Loading takes the real size, late things come in without pushing the page, no flash, nothing blank or false while waiting.
8. **The whole row can be tapped,** not only a small button in it. A row that only opens something is one button with an arrow.
9. **Compare with real apps** people love before inventing a layout.
10. **One loading shape** in the form of the real rows. Never a lone spinner.

## Words

- Riftn, not RIFTN. "Tokens" as a name, "1,000 tokens" after an amount. Never DHB, never "credits".
- "1 follower", not "1 followers". Counters are short: 1.2K. Only money is exact.
- People by name or @handle. Never a wallet address, and never "Someone" first.
- Errors in plain words with a way on. A list that can't load says "Couldn't load" with Retry. An amount we don't know is "—" or nothing, never a false 0.

## Look

- No box per row, no box inside a panel, no 999px pill buttons.
- Titles in drawers: left, 18 px, weight 700, no icon in front, no line under. Everything starts at the same 16 px. Close is one bare X.
- One main button per screen: solid on dark and light Legacy, corner 10, 14 px, weight 600.
- Picture themes use one clear glass: never frosted, never more blur, never a tint. Words never stand straight on the scenery. Dark and light Legacy stay as they are.
- One icon family. No emoji and no typed signs (arrows, ticks, crosses, dots) as icons.
- Search, sort and filters only above a list of 4 or more, never on an empty or failed list.
- Empty is the theme's drawing, one line, one action. Done is one bare icon and one line.
- Buttons on photos and videos are bare outlined icons without boxes.
- Every icon-only button has a name. A picked tab, chip or choice says so: `aria-pressed` on the website, `accessibilityState.selected` in the app. Tap targets are 44 px.

## Use the shared parts

- Both: `StatusWord` (states), `StatusNote` (warnings), `LiveDot`, `PersonName`, `tokenLabel` (after an amount), `tokenName` (as a title), `CharCount`.
- Website: `DrawerContent`, `PageSection`, `PageTabs`, `PageRowsLoading`, `FilePick`.
- App: `SheetTitle`, `SheetRow`, `SettingsToggleRow`, `SettingsOptionModal`, `SceneGlass`, `PageContentSkeleton`.

If the live code on the newest main uses another name, the code wins.

## Traps

- Look at 390 and 360 wide. At 360 look for cut words, hints that end in "…" and labels on two lines. Look at desktop too if it is touched.
- Themes: dark Legacy, light Legacy, Minimal Light and one picture theme (Winter). They fail in different ways.
- Light themes: put the mouse on every button. Words must not vanish, and a black icon must not sit on black.
- Open every menu and pop-up the change touches.
- Use real-life data: long names, no picture, zero, one, many, signed out.
- Still pictures miss flashes. Film anything that opens, loads or moves, and look at it frame by frame.
- The website and the app show the same thing. Fixing one side is half done.

## Never change in passing

Home rows (Moments, Stories), the feed layout, the main menus and bars, the Shorts buttons, prices, warnings, legal and safety texts. These need an approved picture first and ship on their own.

## Before the pull request

- Run the tests of the changed files, and the tests that read every file. Read "passed" before writing that they pass.
- Say only what was looked at. A screen nobody opened is "not looked at", not "fine".
- After it is live, open the real site signed out and look at the changed screen once more.
