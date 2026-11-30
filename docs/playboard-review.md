# CoachDraw as a virtual playboard — review and roadmap

_November 30, 2026_

## Goal

A coach should be able to draw up a breakout, forecheck, zone play or power-play rotation as fast as on a dry-erase board, then hand players (often kids, on a phone or tablet) a version that shows **who goes where, when, and where the puck is** at every moment. Puck movement is optional; some plays are only about skater positioning. The coach also needs to mark up the play live (pen or laser).

## Where the app already stands

The core is strong and ahead of most store apps:

- Accurate rink, full or half ice, auto-rotates on a portrait phone.
- Steps as chapters, with title and coaching point per step.
- Auto pen (from the puck = pass, from the puck carrier = carry, otherwise skate), line clean-up, set-play formations.
- Timing per line (delay, "start when X reaches 55%"), with a mini timeline.
- Viewer: follow a player, swipe between steps, "Step" mode that pauses after each one, loop, pen and laser telestrator, wake lock, share link that needs no account.

## What coaches and players need (research summary)

- **The dry-erase board model is magnets plus marker.** Coaches move a magnet to where the player goes, then draw. Store apps that feel easiest (Hockey ClipPad, Coach Tactic Board, TacticalPad) all lead with drag-and-draw; the animated ones (Hockey Coach Vision, TacticalPad) add frame-by-frame plays on top.
- **Show one phase at a time.** Studies of animated tactical diagrams find that showing the play as a series of key states, each with its arrows, lowers cognitive load, especially for novices and young players. A whole play drawn at once is what overwhelms kids.
- **Watching a line being drawn helps.** Real-time drawn diagrams showed better transfer than pre-drawn ones in at least one study (Fiorella and Mayer); a later study found no difference. Either way, it shows the order of movement, which is the hardest thing to read from a static board.
- **Cues matter more than motion.** Youth soccer work found arrow style and cueing drove understanding. Clear arrows, a findable puck and "where am I going next" matter more than smooth animation.
- **Sharing without an app.** Rinkflow and others stress links that parents and players open with no install. CoachDraw already does this.

## What changed in this pass

| Area | Change | Why |
|---|---|---|
| Playback (editor and viewer) | Each line **draws itself in** behind its player as they skate; the rest of the route shows as a faint dotted line with a ghost arrow. | Players see order and direction, and where they're headed next, without reading the whole diagram at once. |
| Playback | **Puck halo** (soft ring around the puck while playing). | The puck is a 2-ft dot on a phone; kids lose it during passes. |
| Viewer before Play | Shows **only step 1**, not every step's lines. | The first screen a player sees was the busiest one. |
| Editor | **Onion-skin view**: current step bold, earlier steps faint, later steps hidden. | Drawing step 4 on top of steps 5-6 was cluttered and confusing. |
| Editor | **Move the magnets**: on step 2+, dragging a player draws their move (carry if they have the puck); dragging the puck draws a pass. Re-dragging replaces that player's move in the step. Step 1 drag still sets starting spots. A tip in the dock says which. | Matches how coaches use a magnetic board; no tool switching for the most common action. Before, dragging on step 2+ only showed "positions can only be moved on Step 1". |
| Editor | **Passes snap to the receiver** (within 8 ft of a teammate's spot or the end of their move), and a second pass in the same step starts where the first ended. | Before, a slightly-off pass left the puck loose in playback, and chained passes started from the wrong spot. |

Tests: `tests/reveal.test.ts` covers line slicing and per-line progress. All 42 tests, typecheck and build pass.

### Follow-up: "What do I do?" player cards

- Tap a player in the viewer and a card shows **their job for the current step** in plain words, worked out from the drawing: where they skate or carry to (named spots like the slot, point, half-wall, net front), who they pass to or take a pass from (lead passes included), shots, and waits ("When LW's carry is 50% done, skate to the slot"). It stays up while the drill plays; *All steps* lists every step and jumps to one.
- The coach can replace any job with their own words in the editor (player → *Job, color & more…* → *Job in step N*). Stored on the step as `roles`, so shared links show it too.
- Code: `shared/roles.ts`, tests in `tests/roles.test.ts`.

### Follow-up: Quiz mode ("where do I go?")

- The **?** button in the viewer starts a quiz. The player taps who they are (or it uses the player they were following), then for each step drags a **?** dot to where they think they finish. That step's lines stay hidden until they answer.
- **Check** plays the step and rings the right spot: green "Spot on!" within 10 ft, amber "Close" within 25 ft, red "Not quite" with the distance. Their job for the step is shown underneath. Standing still is a valid answer ("Stays here").
- At the end: score per step as coloured dots, *Try again* or *Done*. Works on shared links, and on the rotated phone rink.
- Code: `shared/quiz.ts` (answer and grading, tested in `tests/quiz.test.ts`) and `web/src/view/quiz.tsx` (flow, overlay and card).

### Follow-up: Recorded talk-throughs

- The drill owner presses the red **record** button in the viewer and coaches as usual: play, pause, scrub, change steps, follow a player, draw or use the laser. A REC pill shows the time and a Stop button. The microphone is optional; without it the board is still recorded.
- On Stop they name it and save. Players see a **Coach's talk-through** button above the controls (and every talk-through in the steps sheet), on the coach's view and on shared links. Watching it replays the voice with the board doing exactly what the coach did, with its own play/pause and scrubber.
- Stored as events (drill clock changes, follows, ink strokes) plus compressed audio, so a minute of plain playback is a single clock event. Limits: 15 minutes, 20 per drill, 25 MB of audio. Owner-only to create or delete; shared links can read.
- Code: `shared/recording.ts` (event model, replay, sanitising), `server/recordings.ts` and routes, `web/src/view/talk.tsx` (recorder, replayer, bars). Tests in `tests/recording.test.ts` and `tests/api.test.ts`.
- Not yet tested with a real microphone in this environment; the board-only path and replay were verified in the browser.

### Follow-up: Reads (plays with options)

- A play can fork after any step into two or more options ("What does the far D do?" → "D stays home" / "D pinches"), each with its own steps; options can fork again.
- Editor: ⑂ in the step bar adds a read after the current step (steps already after it become option A, a new step starts option B). The bar shows a switch for the options next to the step they follow; the canvas, timing and playback show only the chosen option. *Steps* shows the play as a tree with the read question and option names, move/delete per option, and *+ Add option*.
- Viewer: playback pauses at each read and asks the players which option they see, without hinting at either; picking one plays it. *Watch again* replays the step before. Talk-throughs record which option was showing.
- Data: `reads` on the drill (each read hangs off the last step of its sequence; a route picks one option per read). `shared/reads.ts` holds routing, adding, removing and clean-up rules, tested in `tests/reads.test.ts`; the server keeps reads and drops malformed ones.
- Fixed on the way: the first animation frame could step the drill clock backwards slightly, which re-triggered the pause when resuming at a read.

### Follow-up: Zones and player links

- *Zones* tool (rail, or long-press empty ice): **Shade a zone** by drawing a loop (simplified to a smooth outline), or **Connect players** by dragging through 2–6 of them. A link is drawn between the players' live positions, so a support triangle or PK box moves with the play; two players give a band (D pair gap).
- Each belongs to the step it was drawn on; *Keep showing in later steps* carries it forward. Tap one for colors, *Label, color & more…*, carry and delete; Erase and the Delete key work too. Labels show on the ice.
- They render in the editor, viewer, shared links, thumbnails and print; they are hidden while a quiz question is open and follow the option chosen at a read. Deleting a player drops them from links (a link with fewer than two players goes).
- Data: `areas` on the drill (`shared/areas.ts`, tested in `tests/areas.test.ts`); the server keeps them and drops malformed ones.

### Follow-up: Practice plans and the team link

- Library has *Drills* and *Practices* tabs. A practice has a title, date, ice time, notes and an ordered list of drills, each with minutes and a focus note. The editor shows each slot's start time and the total (e.g. 6:00 – 6:28 PM), autosaves, and adds drills from a searchable list of your library.
- *Share with team* makes one public link (`/p/…`, phone share sheet or copied). Players see the agenda, tap a drill to open it full-screen with "Focus: …" on the ice and ‹ 2/3 › to move between drills, and can watch that drill's talk-throughs. Only drills listed in the practice (and still in the coach's library) are reachable through the link.
- *Print plan*: schedule table, then each drill's diagram and steps on its own page.
- Data: `practices` table; owner-only API under `/api/practices`, public read under `/api/shared-practice/:token`. Drill slots must be the owner's own drills (others are dropped on save). Covered in `tests/api.test.ts`.

### Follow-up: Pace by age group and slow-motion passes

- Each drill has a playback pace (`doc.pace`): Adult/U18, U15, U13, U11, U9. Skating lines scale by 1 → 0.6 and passes/shots by 1 → 0.5, so a U9 drill plays at kid speed while keeping its timing relationships. *Details → Playback pace*, with a one-tap *Match <age group>* suggestion (`paceForAge` reads "U11", "Peewee", "Squirt", etc.).
- Viewer: *Slow motion on passes and shots* plays at 0.4× while the puck is travelling (`timeline.flights`, `inFlight`). On by default for U9/U11 drills, remembered per device. Talk-throughs record the real playback rate, so slow motion replays faithfully without bloating the recording.
- Phones inside a practice: the ‹ Drill 2 of 3 › control moves to the bottom so the drill name fits in the top bar.
- Tests in `tests/playback.test.ts`. Live slow-motion timing was not measured in the browser here (the preview pane was hidden, which pauses animation); the flight detection and rate logic are unit-tested.

## Recommended next steps (not built yet)

In rough order of value to coaches and players:

1. ~~**"What do I do?" player cards.**~~ **Built** (see below).
2. ~~**Quiz / predict mode.**~~ **Built** (see below).
3. ~~**Opponent reactions and "reads".**~~ **Built** (see below).
4. ~~**Record the telestrator.**~~ **Built** (see below).
5. ~~**Positional zones and support triangles.**~~ **Built** (see below).
6. ~~**Practice plan and team sharing.**~~ **Built** (see below).
7. ~~**Speed presets per age group** and slow-mo on passes.~~ **Built** (see below).

## Sources

- [Hockey Coach Vision](https://apps.apple.com/app/id946933921), [TacticalPad Ice Hockey](https://apps.apple.com/us/app/-/id696728071), [Coach Tactic Board: Hockey](https://apps.apple.com/app/id1196644259), [Hockey ClipPad](https://apps.apple.com/app/id502589069), [Hockey Playview](https://apps.apple.com/us/app/id1074255922), [Rinkflow](https://apps.apple.com/ca/app/rinkflow/id6748967557), [Tap Draws](https://apps.apple.com/us/app/tap-draws/id1270624811)
- [Hockey Canada: Using new tricks to teach the good old game](https://www.hockeycanada.ca/news/using-new-tricks-to-teach-the-good-old-game)
- [Systematic review of dynamic vs static visualizations for tactical learning (IJERPH 2021)](https://pmc.ncbi.nlm.nih.gov/articles/PMC7794790)
- [Visual learning in sport (Vision, MDPI)](https://www.mdpi.com/2411-5150/10/1/2)

### Follow-up: Look, colors and fewer taps

- **One color system** (`shared/palette.ts`). Teams default to emerald green (offense) and violet (defense): neither is near the rink's red or blue, the black puck or the orange cones, and they differ in hue and lightness, so they read apart for colour-blind players. Goalies are a rounded square, the puck is black, cones are orange, zones default to gold, telestrator ink is pink. Ice-cyan is the one accent for actions, selection and "you are here"; red is only for delete and record, green for saved/shared, amber for unsaved.
- **Team kits**: Details and the empty Selected panel offer one-tap pairs (Emerald/Violet, Gold/Teal, Gold/Violet, Teal/Gold). Changing a team recolors its players, lines and player links; hand-picked colors stay. Existing drills still on the old red default were moved to Emerald/Violet once at server start (`PRAGMA user_version` migrations in `server/db.ts`).
- **Categories are colored by phase of play** (skills gold, D-zone teal, neutral violet, attack orange, game/special teams cyan) everywhere they appear: filter chips, cards, the editor title.
- **Library cards**: fixed-size thumbnails (half-ice no longer stretches the card), tap the picture to watch, View and Edit up front, Duplicate and Delete in the ⋯ menu. Filter by tapping category chips (with counts). On phones the list is one column and *New drill* is a floating button; choosing the ice shows little rink pictures.
- **Naming and categorizing**: the drill title in the editor shows its category and age; tapping it opens Details (before: ⋯ → Drill details & notes). Category and age group are one-tap chips, minutes a −/+ stepper. A new drill opens straight on Details with the name selected.
- **Finger-sized players**: on small screens players and the puck scale up (to about 26 px across) without moving their spots on the ice (`tokenScaleFor`).
