# CoachDraw

A web app for hockey coaches to design drills and plays on an accurate NHL-size rink, draw player movement, and play the drill back step by step.

## Run with Docker

```sh
cp .env.example .env          # then set SESSION_SECRET (openssl rand -hex 32)
docker compose up --build -d
open http://localhost:8080
```

Accounts and drills are stored in SQLite in the `coachdraw-data` Docker volume (`/data`). Create an account on the sign-in page; new accounts start with seven editable sample drills.
Set `COOKIE_SECURE=true` when serving over HTTPS.

## Using it

- **Layout**: the ice fills the screen. A tool rail (Select, Players, Draw, Erase) sits beside it, with steps and playback along the bottom and undo/redo/menu on top. On a phone held upright, a full-length rink turns 90° so it uses the tall screen (⋯ menu → turn the ice to override). Details, steps, timing and the selected item's options open in a side panel (iPad) or bottom sheet (phone) that the ice makes room for. Everything is sized for fingers; installing to the iPad/iPhone home screen gives a chrome-free full-screen app.
- **Rink**: full ice or half ice (right/left), from the ⋯ menu. Drill data always uses full-ice coordinates, so switching views never loses anything.
- **Players**: tap *Players*, pick a team and a position (or puck/cone), then tap the ice. Offense/Defense team colors are editable (palette or custom color). *Standard lineup* drops C/LW/RW (offense) and LD/RD (defense) on the ice.
- **Set plays**: the *Set plays* button drops a ready-made setup (breakout, 2-1-2 forecheck, power play 1-3-1 / 2-1-2, 3-2 zone offense, with a penalty-kill box where it fits) on the ice, with the puck on the right stick. Then just draw where everyone goes.
- **Draw movement**: tap *Draw* and drag. *Auto* (the default) picks the line for you: from the puck it is a pass (a pass that ends in the net becomes a shot), from the puck carrier a carry, from anyone else a skate. To force a type, pick it, then drag on the ice starting on a player (tap *Done* when finished): Skate (dashed), Carry (wavy, puck follows), Back (backward skating), Pass (double line, moves the puck), Shot (heavy line).
  *Clean up my lines* straightens near-straight strokes, rounds hand-drawn circles into true circles, and smooths curves.
- **One per position**: each team can have only one C, LW, RW, LD, RD and G (plus any number of generic X players) and one puck. Taken positions are greyed out; changing a player to a taken position swaps the two.
- **Quick actions**: tap a player or line (right-click with a mouse) to change position/team, start a line, change a line's type, or delete it. Long-press (right-click) empty ice to add a player right there or pick a draw tool.
- **Timing within a step** (the Timing panel, clock button in the bottom bar): every line is a bar on a mini timeline. Empty space before a bar is the player *holding in place*. Drag a bar to delay it, drag its right edge to change speed. Or select a line and choose *Start when another line reaches a point…*: the player holds until the other player is, say, 55% along their line (shown as a ◇ marker you can drag on the ice). Use *Preview step* to test just that step.
- **Player jobs**: each player's job per step is written automatically from the lines you draw (skate/carry to a named spot such as the slot, point or half-wall, passes to and from teammates, shots, waits). To say it your way, select the player (*Job, color & more…*) and type in *Job in step N*; clear the box to go back to the automatic text.
- **Steps** are chapters: everything drawn in a step happens at the same time, steps play in order. Each step has a title and coaching points. Players appear in each step where the previous one ended.
- **Pace for your age group**: in *Details*, *Playback pace* (Adult/U18, U15, U13, U11, U9) slows skating and the puck so the animation looks like your team; *Match U11* appears when the age group suggests a different pace. In the viewer's steps sheet, *Slow motion on passes and shots* slows playback while the puck is travelling (on by default for U9/U11 drills; each device remembers the choice).
- **Practice plans** (*Practices* tab in the library): *New practice*, set the date and ice time, then add drills from the list on the right. Set minutes per drill (the plan shows each drill's start time and the total), add a focus note per drill ("Head up before the outlet") and notes for the team, reorder or remove. *Share with team* creates one link (no account needed): players get tonight's agenda on their phone, tap a drill to open it full-screen with today's focus and ‹ › to go to the next drill, including any talk-throughs. *Team view* shows the coach the same page; *Print plan* prints the schedule and then each drill's diagram on its own page. Stop sharing any time.
- **Zones and player links** (*Zones* in the tool rail, or long-press empty ice): *Shade a zone* — draw a loop around an area (the slot, a coverage zone, where to get open). *Connect players* — drag through 2–6 players to join them (support triangle, D pair, PK box); the shape follows them as they skate. Tap one to recolor it, label it, keep it showing in later steps, or delete it; Erase works on them too. They belong to the step they were drawn on and show in the viewer and on prints.
- **Reads (plays with options)**: tap ⑂ in the step bar (or ⑂ on a step in *Steps*) to fork the play after the current step, e.g. *What does the far D do?* → *D stays home* / *D pinches*. Steps already after it become the first option and a new step starts the second; add more options with *+ Add option*. The step bar shows a switch for the options: pick one and draw what happens in it (players start where the step before the read left them). Name the read and its options in *Steps*; deleting an option removes its steps, and a read with one option left folds back into the play. In the viewer the play **pauses at each read** and asks players which option they see, then plays that option (*Watch again* replays the step before). The steps sheet lets anyone switch options. Print and thumbnails show the first option, and print lists every read.
- **Move the magnets**: on Step 2 and later, just drag a player (Select tool) to where they skate; the line is drawn for you (a carry if they have the puck). Drag the puck to pass; a pass released near a teammate lands on their stick, and a second pass in the same step starts where the first one ended. Dragging a player again replaces their move in that step. On Step 1, dragging sets the starting spots.
- **One step at a time**: the ice shows the current step bold, earlier steps faint, and later steps hidden, so a busy play never turns into spaghetti.
- **Viewing on a phone or tablet** (the eye button, or a shared link): tap a player to *follow* them (everyone else fades, their lines stay bold) and see **their job** for the step in plain words ("Skate to the red line, then take the pass from C"), which stays on screen while the drill plays; *All steps* lists their job in every step, swipe left/right to change step, **Step** mode pauses after each step so a coach can explain it (arrows then play the next step), **↻** loops, and the pen/laser draws over the play.
- **Talk-throughs** (red record button in the viewer, drill owner only): record your voice while you play, pause, scrub, change steps, follow players and draw or laser on the ice. Name and save it; players watch it from the *Coach's talk-through* button or the steps sheet, including on shared links, with the board doing exactly what you did in time with your voice. If the microphone is blocked it records the board only. Up to 15 minutes and 20 talk-throughs per drill; delete them from the steps sheet.
- **Quiz: where do I go?** (the ? button in the viewer): a player picks who they are, then for each step drags a ? dot to where they think they finish. *Check* plays the step, rings the right spot (green spot on within 10 ft, amber close within 25 ft, red not quite) and shows their job; at the end they get a score per step and can try again. The step's lines stay hidden until they answer.
- **Playback**: play/pause, previous/next step, scrub, play all or one step, 0.5×/1×/2×. Players, puck, passes and shots animate. Each line draws itself in behind its player as they skate it, with a faint dotted route ahead showing where they are going; the puck gets a halo so it is easy to follow on a phone.
- **Share** a read-only link (with playback), download a **PNG**, **Print / Save as PDF**, export/import **JSON**.
- Shortcuts: ⌘/Ctrl+Z undo, ⇧⌘Z redo, Delete removes selection, Space play/pause, Esc deselect.

## Development

```sh
npm install
npm run dev        # API on :3000, Vite on :5173
npm test           # vitest: geometry cleanup, playback engine, sample drills, API auth/ownership
npm run typecheck
```

Layout: `shared/` (types, geometry, playback engine — used by both sides), `server/` (Express + SQLite), `web/` (React + Vite, SVG rink).
