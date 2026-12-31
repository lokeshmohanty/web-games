# Stack Up

Swipe the table and every stack of chips slides. Two stacks of the same height that meet become one stack, a chip taller. Then a new stack lands on an empty spot. Build tall stacks for points. Play alone, take turns on one board with friends and bots, or race them on the same chips.

## How to play
- Swipe up, down, left or right. Every stack slides that way as far as it can.
- Two stacks of the same height that meet become one stack a chip taller. A stack made this way does not merge again in the same swipe. In a row of three equal stacks, the two nearest the wall you swiped toward merge.
- After every swipe that moves something, one new stack lands on an empty spot: a single chip, or now and then a stack of two. A swipe that moves nothing does not count.
- When the board is full and no swipe can bring two stacks of the same height together, there is **no space left for new chips**, and that board's game is over.

## The setup
- With two or more players the host picks the **mode**: **Turns** (the default) or **Race**.
- The host also picks the **board** (4 × 4 or 5 × 5), the **game length** (1, 3, 5 or 10 minutes, or no limit) and a **target stack** (8, 9, 10, 11, or none). The defaults are 4 × 4, 3 minutes and a stack of 9. With no limit, play goes on until there is no space left for new chips.
- The host starts a **new game** or **today's chips**, which are the same for everyone that day on that board.
- The host also picks the **challenge**: **Normal** (the default), **Zen** or **Sprint** (below). Today's chips are always played in normal, whatever is picked.
- The settings are asked only before the first game. **PLAY AGAIN** starts the next game straight away with the same settings. At the end, the host's **Next game · CHANGE** changes the mode, the board, the length, the target or the chips for the next one.

## Turns
- Everybody plays **one board**, one swipe at a time, round the table. The host swipes first; in the next game, the next player does.
- The points your swipe makes are yours. The strip at the top shows everyone's score, lights up whose turn it is, and shows **+points** by the name of whoever just scored.
- A swipe that moves nothing does not count, and it is still your turn.
- Only the player whose turn it is can swipe; everyone else sees the board move.
- Bots take their turn after a short moment. Friends on one phone pass it round, and the game says whose turn it is.
- The game ends when someone builds the target stack (they win at once), when time runs out, or when there is no space left for new chips. Then the highest score wins, and equal scores share a place.
- Anyone who leaves is skipped from then on, and placed last.

## The race
- Everyone plays their own board. The chips are the same for everyone: the 20th stack to land has the same height for every player, and lands on the same draw among each player's empty spots. Boards still differ, because players swipe differently.
- The strip at the top shows each racer's score and tallest stack.
- If your board has no space left for new chips, your score stands and the race goes on for everyone else.
- Bots race too. Each one swipes about once a second. If every person is out of space, the bots hurry: they play out the time they had left (or, with no limit, the rest of their games) in a few seconds. The wait is never more than 10 seconds: then the race is **called**, and the bots are placed by the scores they have.
- The first player to build the target stack wins at once. Otherwise, when time runs out (or every board is out of space, or the race is called), the highest score wins. Equal scores share a place.
- Anyone who leaves during a race is placed last.

## Challenges
- **Zen** is for one person alone (no bots, nobody on the phone beside you). There is no clock, so the game length is not asked, and nothing can be lost: build the target stack and it counts as **solved**; if the board fills up first the game just ends, with no fail. Its scores are not kept as bests. Not offered at a table.
- **Sprint** is a race to a stack of **6** in **one minute**, on the board you pick, alone or at a table (turns or race). Build it in time and it is solved (alone) or you win (a table); when the minute ends first it is **not solved**. Its scores are not kept as bests, and the length and target you had picked come back for the next normal game.
- Results of a challenge carry `facts.mode` (`zen` or `sprint`); normal play carries none. Best score and tallest stack are kept from normal play only.

## Scoring
- A merge that makes a stack of height *h* scores 2 to the power *h*: 4 points for a stack of 2, 8 for a stack of 3, and so on, doubling each time.

## Alone
- You play for a high score and a tall stack. Your best score and tallest stack on each board are kept, from games alone and races. Scores in Turns are shared out, so they are not kept as bests.
- Leave a game alone (with or without bots) before it ends, or reload the page, and it is kept on your phone: the board, the scores and the time left. Open Stack Up again and **RESUME** it, or start a **NEW GAME** instead. A finished game is not kept.

## Example
A row reads 1, 1, 2 and empty. Swipe left: the two 1s become a 2 at the wall, and the 2 slides up beside it: 2, 2, empty, empty, for 4 points. The new 2 does not merge again in that swipe. Swipe left again and the two 2s become a 3, for 8 more.

## Controls
- **Swipe** the board. A quick flick slides the stacks faster.
- **Tap near an edge** to slide toward it.
- **Keyboard:** arrow keys or W, A, S, D.
