# Guess the Word

A five-letter word is hidden. You have six guesses to find it, and every guess tells you something about its letters. Play alone, or race friends and bots: everyone hunts the same word at once.

## Setting up
- The host picks before the first game. PLAY AGAIN deals the next word at once: a new word (after today's word too), on the same hints, timer and bots. At the end the host sees **Next game: … · CHANGE** to pick the next one; today's word can be picked there only if this run has not played it yet.
- **Hints:** **ANY WORD** (the default: guess any word you like) or **USE THEM** (every hint you find must be used again: a letter found in its place stays there, a letter found in the word is in every later guess).
- **Timer** (with others only): **60 S** (the default), **120 S** or **OFF**: the time for each guess, from the deal or your last guess. Run out and that row is lost: it shows struck through, every letter plain. A guess sent in the last moment that reaches the host after the time is up loses the row too, but your word stays typed for the next one. Run out of rows and your game is over. The count shows at the top in your last 15 seconds. Alone there is no timer.
- **Bots** (with bots only): the arcade's bot level, **EASY**, **MEDIUM** (the default) or **HARD**, picked on the pre-game page.
- **TODAY'S WORD** is the same for everyone that day (the day by the host's clock). **A NEW WORD** deals a fresh one.

## How to play
- Type a five-letter word and press **ENTER**. It must be in the word list; a word that is not is refused at once and costs nothing.
- The blocks turn over, and each shows a mark:
  - **Inked** (filled, a small square in its corner): the letter is in the word, in this place.
  - **Ringed** (an outlined block, a small ring in its corner): the letter is in the word, in another place.
  - **Plain** (sunk into the tray, the letter faint): the letter is not in the word.
- **Repeated letters:** a letter is marked as often as the word has it. Letters in their place are marked first, then the others from the left; any more of that letter are plain. Guess **SPEED** when the word is **ABIDE**: one E is ringed and the other plain, because ABIDE has one E.
- The keys show the best mark each letter has had (a plain one is struck through).
- Six guesses without the word and your game is over; the word is shown at the end.

## Racing
- Everyone gets the same word. You see the others' rows as marks only, never their letters, and they see yours the same way.
- Bots play too. They think like a careful player — keep the words that fit every mark, and pick one that would narrow them down most — but not perfectly. A hard bot takes about 4 guesses and 12–26 s a guess; a medium one about 4.3, an easy one about 4.8 (a miss counted as 7), each 20–45 s a guess.
- Once every person is done, the bots still playing finish quickly, so nobody waits on them.
- The race ends when everyone has found the word, used their six guesses (the timer uses them up too), or left.

## Winning
- Those who found the word come first: **fewer guesses** win, and at the same number of guesses, **the quicker**. Time runs from the deal.
- Then those who did not, by their best row (a letter in place counts more than one in the word), then the quicker. A player who leaves the party is placed last.
- Alone, the end says how you did: **GOT IT IN 3 · 1:05**, or **IT WAS …**. Your fewest guesses and best time are kept.

## Who sees what
- Only the host's phone knows the word. Your guess goes to the host, which marks it and sends back the marks, so a guess takes a moment to turn over. No other phone is sent the word before the end, or anyone's letters but its own.
- The host's phone holds everything (as in every game here), and so does a copy kept for whoever takes over if the host leaves.
- **Today's word** is worked out the same way on every phone from the date, so a phone could work it out in advance. That is fine for a game among friends; a new word is drawn by the host and never sent.

## The words
- Any word in **ENABLE**, a public-domain list of 8,636 five-letter words, is a guess.
- The answers are 2,485 common words chosen from it with two freely licensed sources: **SCOWL**'s word levels (Kevin Atkinson; its levels draw on public-domain lists, inflections from WordNet 1.6 by Princeton University, and American spellings from VarCon) and **English Wikipedia** word counts (Ilya Semenov's lists, MIT). No plurals, no names, nothing offensive. The notices of both are in full at the top of `five-letters-words.js`; README.md has the sources.
- A new word is never one that anyone at the table has been dealt on their phone before (each phone tells the host its list), until there are none left; then only the host's list counts, and once the host has had them all, its list starts again. Today's word goes through the whole list before it repeats (the themes below never change it).

## Controls
- **Tap** the keys under the tray: the letters, **ENTER**, and **⌫** to take a letter back.
- **Keyboard:** type the letters, **Enter** to guess, **Backspace** to take one back. After a button outside the game (the rules, say), a click on the tray or on a key gives the game the keyboard again.

## Your word book, your usual, the week's theme
- **WORDS** on the setup opens your word book: every answer you have found on this phone, in a list by first letter, with the guesses it took and the day, a short meaning under each (from WordNet, fetched only when you open the book), "48 words found", and a histogram of how your games ended (1 to 6 guesses, and misses). A word is in it once; its first day and fewest guesses are kept. Only your own games count, not a rival's, and a game you left counts for nothing. It is kept on this phone and nowhere else.
- **Your usual:** playing today's word alone, a faint line under the bar says your average guesses over the games you have found the word, and your best time ("Your usual: 3.8 guesses · best 0:42"). Nothing shows until you have a win.
- **Themed weeks:** every week (Monday to Sunday) has a theme, the same for everybody: Animals, Food & drink, Body, Nature, Motion, People or Things we make (sorted by WordNet's lexicographer files, README.md). The setup says it ("Animals week"). **WORDS** on the setup can be **ANY WORD** (the default) or the week's theme, for free play: new words come from that theme, none twice until you have had them all. Today's word is not chosen by the theme; when it happens to be of the week's theme, the end card says so.
