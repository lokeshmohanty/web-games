# web-games

Thirteen games for [the arcade](https://www.lokeshmohanty.in/games/) — and the
worked example of a games repository the arcade lists. Nothing here is
special: it is registered exactly as anyone's repository would be
(`registry/lokeshmohanty/web-games.json` in
[lokeshmohanty/games](https://github.com/lokeshmohanty/games)).

| Game | Folder | SDK | Shows how to… |
|---|---|---|---|
| Draw & Guess | [`draw-guess/`](draw-guess) | v2, managed | managed state with a stream beside it: the rules on the host, the drawing on a channel; a game with no bots. A paper sheet and a toolbar (inks, pens, eraser, fill, undo), the drawer picks one of three words, 522 words in seven sets the host picks; the host also sets the drawing time (60/45/90 s) and turns each (2/1/3) |
| Bubble Rush | [`bubble-rush/`](bubble-rush) | v2, managed, ticking | real time where a tap is judged on the phone that made it, at once, and the host takes its word (the same scoring rule on both); free-for-all or teams (a `"teams"` result), bots on every seat; host settings: a 60/30/90 s round (the frenzy always the last 10 s), bombs on/off |
| Sudoku | [`sudoku/`](sudoku) | v2, managed | play alone with `seats.min: 1`, or race: the host deals one puzzle, phones report only progress; a seeded daily puzzle; the host picks the level and mistakes (unlimited, or three and you're out) for everyone; modes beside them (**Zen** alone: no clock, never failed; **Sprint**: the Easy grid in 3 minutes; **Hard**: no notes, no highlights) with `facts.mode` only for a mode and the daily always normal; a mastery ladder (3 solves of a level opens the next, never locking a level already played, an "Unlock all" escape) kept in the game's own `store` |
| Stack Up | [`stack-up/`](stack-up) | v2, managed | two modes, the host's pick: **turns** (the default with 2+ players) — one shared board on the host, swiped in seat order, each swipe's merge points credited to the swiper, the page replaying each swipe from the seed; and a same-seed **race** — every phone plays its own board from the host's seed and reports only score and tallest stack, bots play real boards on the host and hurry once every person is out of space; people on one phone take turns; swipe with the stacks sliding and merging physically, tap an edge, or keys; host settings the first time only: mode, 4×4 / 5×5, 1/3/5/10 min or no limit, a target stack; today's chips seeded per day (no public daily board: its `facts.board` is the size's label and it has no `dailyDate`); a game played alone (bots allowed) is kept on the phone and offered back as RESUME; challenges beside the mode: **Zen** (alone, no clock, never failed) and **Sprint** (a stack of 6 in one minute, alone or at a table), each setting its own length and target while the host's picks are kept; today's chips always normal; `facts.mode` only for a challenge (the old one is `facts.how`) |
| Defuse | [`defuse/`](defuse) | v2, managed | a mine-deduction race on Sudoku's pattern: one seeded field dealt from a shared safe opening and checked solvable without a guess by the game's own solver (re-dealt when it is not), bots that are that solver at a person's pace, hold to tag; host settings: Small / Medium / Large (the large one panned and zoomed), a hit costs 15 s or puts you out; modes (**Zen** alone: hits are only counted; **Sprint**: a Small field in 90 s) with `facts.mode` only for a mode and the daily always normal; sizes unlock after 3 clears of the one before (never locking one already played, "Unlock all" to skip); a daily field |
| Tile Trail | [`tile-trail/`](tile-trail) | v2, managed | a tile-matching race on Defuse's pattern: one layered layout dealt so it can always be cleared (the dealer plays it through with blank tiles, then paints each pair it lifted), every phone clearing its own copy and reporting only tiles cleared; bots that are a greedy solver looking two pairs ahead, at a person's pace; tap or drag a tile onto its twin, or keys; host settings the first time only: Pond / Lantern / Two Hills (each fits a phone whole), shuffles none / 1 / 3 / any at +15 s each; modes in the setup: zen (alone: no clock, free shuffles, never fails) and a 2-minute Pond sprint, a daily always normal; a layout ladder (3 clears unlock the next, grandfathered, "Unlock all") kept in the game's own storage; a daily deal |
| Five in a Row | [`five-in-a-row/`](five-in-a-row) | v2, managed | a board with no edges (pan, pinch and wheel on a canvas), two to four seats with empty ones left empty, who opens taking turns (`first`), a bot that reads lines; host settings: four, five or six to win, a longer line counting or not (the bot reads any length) |
| Snakes & Ladders | [`snakes-and-ladders/`](snakes-and-ladders) | v2, managed | a fresh board dealt from the seed and checked fair each game, the die rolled on the host from state that travels to the heir, moves animated without holding anyone up; host settings: exactly 100 or bounce back, a balanced board or more snakes or more ladders (each tuned to its own length) |
| Ludo | [`ludo/`](ludo) | v2, managed | a board game with a die: a seeded die whose state rides in the snapshot (an heir rolls on), a host's setup the first time and a 'Next game · CHANGE' at the end (board, teams and house rules: a capture rolls again, out on a 6 or a 1 too, three 6s, four tokens or two), a bot's whole turn as one move with an event log every phone plays through, a `"teams"` result |
| Pairs | [`pairs/`](pairs) | v2, managed | a memory game on one shared board, turn-based: a pair keeps the turn, a miss passes it; only the faces that are up ever leave the host; bots that remember what they saw, imperfectly (the arcade's Easy / Medium / Hard), and wait while a miss is on show; a `leave` hook that passes a turn on when its player goes; cards turned in 3D the way they were pushed; host settings the first time only: 4×4 / 4×6 / 6×6 and animals, food or shapes |
| Bingo Night | [`bingo-night/`](bingo-night) | v2, managed, ticking | two presets behind one wrapper (`bingo-night-turns-rules.js`), the host picks in the setup and again at the end: **1–25 · Take turns** (the default: each player writes 1–25 on an empty card against a clock, drag to swap; players take turns calling, with a random call if the call time runs out; strikes by hand, a claim judged on the calls and the card; play on for places, shared on the same call, with a live winners board and every card revealed at the end; first line / 3 lines / 5 lines, Easy / Medium / Hard bots) and **Caller · 75-ball**, a caller on the host's tick: each phone gets only its own card and the balls called so far, and no ball exists before the host draws it (not even in the heir's copy); a claim judged on the balls its phone had shown, not the daubs, sent with a number so a resend after a lost link or a new host is taken once; daubs kept on the phone and back after a reload; bots that daub and claim at a person's pace; the heir's caller carries on, on the caller's own clock; host settings the first time only: slow / normal / fast calls, any line / four corners / full house |
| Pixel Logic | [`pixel-logic/`](pixel-logic) | v2, managed | a picture-logic (nonogram) race on Defuse's pattern: one seeded picture, kept only when a line solver settles every cell (so its answer is the only one, and needs no guess), every phone filling its own copy and reporting only cells right; bots that are that line solver, read a slice at a time, at a person's pace; drag along a line to fill or cross a run (the first cell sets which), two taps on small cells, a hold crosses; host settings the first time only: 5×5 / 10×10 / 15×15 (panned and zoomed), mistakes shown in red or +10 s; a daily puzzle |
| Guess the Word | [`five-letters/`](five-letters) | v2, managed | a secret kept on the host: a guess goes to the host, which marks it, so each phone's view holds its own rows, everyone's marks (never their letters) and the word only at the end; a same-word race and a word of the day, words dealt from each device's own deck so none repeats until all have been; bots that keep the words fitting every mark and pick by entropy on a sample (a few ms a guess), the arcade's Easy / Medium / Hard, at a person's pace, hurrying once every person is done; a guess timer the game runs itself (no one is "on turn"): a lapsed guess loses its row; host settings the first time only: any word / use your hints, 60 s / 120 s / no timer |

The arcade's SDK v2 is documented in
[docs/sdk-v2.md](https://github.com/lokeshmohanty/games/blob/main/docs/sdk-v2.md):
**managed** games write rules (`init / apply / view / turn / bot / result /
snapshot / restore`, and `tick` for real time) and the platform runs them on
the host; games whose secrets the host must not see stay on the **protocol**
(Layer 1) and use the shell's services.

**Bot levels.** A game with bots that sets `"botLevels": true` in game.json gets
the shell's Easy / Medium / Hard picker; the pick arrives as `opts.botLevel` in
`init` (`"easy" | "medium" | "hard"`, missing or unknown is medium), one level
for every bot in the match, and is kept in the game's state so a reload or an
heir keeps it. Each game's `BOT` table (in its rules file) says what a level
changes; each test plays the levels against each other or against a yardstick.
Snakes and Ladders is pure chance and Draw & Guess has no bots: neither opts in.

Each folder is one game:

```
game.json          the manifest (id, name, kind, seats, licence, "sdk": 2…)
index.html         the entry page — only the game's own scripts
<game>-rules.js    the rules (and the bot): no document, no platform
<game>.js          the page: arcade.managed(rules) and a view, or the protocol
preview.gif        the portal card
test-<game>.mjs    rules tests (not served)
```

Two scripts are shared. Ludo and Snakes & Ladders roll the same CSS 3D
cube, `shared/die.js`, flicked across the board — it tumbles the way it was
thrown, hops, bounces off the edges and comes to rest on the host's roll, a
different path every time. Sudoku, Five in a Row, Bubble Rush, Draw & Guess,
Stack Up, Defuse, Pairs, Tile Trail, Bingo Night, Pixel Logic and Guess the Word make their sounds and buzzes with
`shared/feel.js`, a tiny Web Audio synth (no sound files). Both follow the
player's sound and vibration settings in the arcade.
The arcade copies only a game's own folder, so each game carries a
checked-in copy, written by `node shared/sync.mjs` — edit the file in
`shared/`, never a copy, then run it.

Five in a Row, Ludo, Snakes & Ladders and Pairs also seat **people on one phone**
(`"sameDevice": "open"` in game.json): at the arcade's table any bot seat can
be a PERSON, someone beside you, and the platform passes the phone — it acts
for whichever of the phone's seats is on turn and sends that seat's view.
The games only name the seat on turn (in its colour) instead of saying
"you" (`arcade.shared`; the arcade's docs/sdk-v2.md "People on the host's
phone").

## Play one from your machine

```sh
curl -fsSLO https://www.lokeshmohanty.in/games/sdk/v1/dev-server.mjs
node dev-server.mjs
```

and open the link it prints for a game: the live arcade loads it from this
folder. Edit, reload. **PLAY A BOT** to play alone; **INVITE A FRIEND** and
open the invite in a second tab to play yourself.

## Test

The rules tests need nothing but Node — each loads its game's `-rules.js` —
and so does the check that every game's copy of `die.js` and `feel.js` is
still the one in `shared/`:

```sh
node shared/sync.mjs --check && for t in */test-*.mjs; do node "$t" || exit 1; done
```

And the arcade's own check, with a browser, from a checkout of
`lokeshmohanty/games` next to this one:

```sh
just validate-game ../web-games/ludo  # or every folder at once
```

## Guess the Word's words

`five-letters/five-letters-words.js` is generated; only it ships. To build
it again (the downloads go to a folder you name, outside the repository;
each is checked against its SHA-256 first):

```sh
node five-letters/tools/build-words.mjs /tmp/five-letters-sources
```

- **Guesses (8,636):** every five-letter word in **ENABLE** (Enhanced North
  American Benchmark LEXicon), which is in the public domain.
  `enable1.txt` from github.com/dolph/dictionary at commit 694bf95.
- **Answers (2,485):** the common ones among them, chosen by:
  - **SCOWL** 2020.12.07 (Spell Checker Oriented Word Lists, Kevin
    Atkinson, wordlist.aspell.net): a word at size level 35 or below, or at
    40–50 when Wikipedia uses it 200 times or more; nothing SCOWL lists more
    commonly as a name. Its notice:

    > Copyright 2000-2018 by Kevin Atkinson
    >
    > Permission to use, copy, modify, distribute and sell these word
    > lists, the associated scripts, the output created from the scripts,
    > and its documentation for any purpose is hereby granted without fee,
    > provided that the above copyright notice appears in all copies and
    > that both that copyright notice and this permission notice appear in
    > supporting documentation. Kevin Atkinson makes no representations
    > about the suitability of this array for any purpose. It is provided
    > "as is" without express or implied warranty.

    The levels used (50 and below) are built from public-domain lists
    (Moby Words II, Brian Kelk's UK word list, Alan Beale's 12Dicts and
    3esl, the 1990 US census names, the Jargon File), with the likely
    inflections of their words added from Kevin Atkinson's inflection
    database, which was made with WordNet 1.6 and so carries Princeton's
    notice:

    > WordNet 1.6 Copyright 1997 by Princeton University. All rights
    > reserved.
    >
    > THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON
    > UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR
    > IMPLIED. BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON
    > UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-
    > ABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE OF THE
    > LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT INFRINGE ANY
    > THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR OTHER RIGHTS.

    The American spellings (`american-words.*`: color, honor, fiber…) come
    from VarCon (Kevin Atkinson and Benjamin Titze, notices like the one
    above) over Geoff Kuenning's Ispell lists (a BSD-style notice). The
    generated `five-letters-words.js` carries SCOWL's whole `Copyright`
    file — every one of these notices, verbatim — at its top, and the
    Wikipedia counts' MIT licence beside it, so they ship with the words.
  - **English Wikipedia word counts** (2023-04-13) from
    github.com/IlyaSemenov/wikipedia-word-frequency at commit 798ea90, MIT
    licence (Copyright (c) 2015 Ilya Semenov): a level-35 word is kept when
    used 20 times or more.
  - then no plurals in -s (a word whose stem is a word: cards, boxes,
    flies, elves) or irregular plurals (cacti, media, algae; teeth, geese,
    women), and none of the words in `SKIP` in the build script:
    offensive, crude, archaic, name-like or obscure, a judgement written
    down there.

No commercial game's word list was used or compared against.

## Guess the Word's meanings and themes

The word book (WORDS on the setup screen) shows a short meaning under each
word found. They are the first definition of each answer's most used sense
in **WordNet 3.1**, Princeton University, from the `wordnet-db` 3.1.14 npm
package (WordNet's own `dict/` files). WordNet's licence is permissive (use,
copy, modify and distribute for any purpose without fee, provided the notice
below stays with every copy), so it is in the generated
`five-letters/five-letters-meanings.json` too, as `_notice`. 2,420 of the
2,485 answers have one (an inflection such as "baked" shows its base word's
meaning, marked "(bake)"); a guess that is not an answer has none.

The file is 142 KB, about 54 KB gzipped. It is not loaded with the game: the
book fetches it (the `asset` message) the first time it is opened. To build
it again (the download goes to a folder you name, outside the repository,
and is checked against its SHA-256 first):

```sh
node five-letters/tools/build-meanings.mjs /tmp/five-letters-sources
```

### The themed weeks

The same WordNet data sorts the answers into themes for Guess the Word's
themed weeks: each answer goes to the theme of the lexicographer file
(`noun.animal`, `noun.food`, `noun.body`, `verb.motion` …) of its first
meaning, only where WordNet has the word as itself. A theme with fewer than
40 answers is left out (Feelings, with 38, is). The seven that remain are
Animals, Food & drink, Body, Nature, Motion, People and Things we make
(48 to 237 answers each), in the generated `five-letters/five-letters-themes.js`
(6.6 KB, loaded with the game, so the host's rules can read it), built by the same
`tools/build-meanings.mjs` run, and carrying the same notice (below) in its
header. Every week (Monday to Sunday) has one theme, the same on every
phone. The theme is a label and a pool for free play ("this week's theme");
it never picks the daily word, which keeps the whole list in its one fixed
shuffle, so every date has the word it always had. Only when that word
happens to be of the week's theme does the end card say so. With the file
missing there are no themed weeks.

WordNet's notice, as it must travel with its data:

    > This software and database is being provided to you, the LICENSEE, by
    > Princeton University under the following license.  By obtaining, using
    > and/or copying this software and database, you agree that you have
    > read, understood, and will comply with these terms and conditions.:
    >
    > Permission to use, copy, modify and distribute this software and
    > database and its documentation for any purpose and without fee or
    > royalty is hereby granted, provided that you agree to comply with
    > the following copyright notice and statements, including the disclaimer,
    > and that the same appear on ALL copies of the software, database and
    > documentation, including modifications that you make for internal
    > use or for distribution.
    >
    > WordNet 3.1 Copyright 2011 by Princeton University.  All rights reserved.
    >
    > THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON
    > UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR
    > IMPLIED.  BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON
    > UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-
    > ABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE
    > OF THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT
    > INFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR
    > OTHER RIGHTS.
    >
    > The name of Princeton University or Princeton may not be used in
    > advertising or publicity pertaining to distribution of the software
    > and/or database.  Title to copyright in this software, database and
    > any associated documentation shall at all times remain with
    > Princeton University and LICENSEE agrees to preserve same.

## Shipping a change

Commit and push here, then open a pull request on `lokeshmohanty/games`
bumping `"commit"` in `registry/lokeshmohanty/web-games.json` to the new
sha. The workflow is the same for anyone: see
[CONTRIBUTING.md](https://github.com/lokeshmohanty/games/blob/main/CONTRIBUTING.md).

MIT licensed.
