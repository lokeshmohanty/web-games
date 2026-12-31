# Defuse

A panel of armoured plates, some hiding a charge. Probe a plate to open it: it shows how many charges touch it. Work out where the charges are and clear every safe plate. Everyone races on the same field, and the first to clear it wins. Bots can join the race, or you can play alone against the clock.

## Setting up
- The host picks before the first game. PLAY AGAIN deals a new field at once on the same choices. At the end the host sees **Next game: … · CHANGE** to pick the next one.
- **Size:** **Small** (9 by 12, 18 charges), **Medium** (10 by 16, 30 charges) or **Large** (16 by 24, 80 charges). Large is bigger than a phone's screen, so you pan and zoom it.
- **On a hit:** **+15 S** (the default: the panel locks for 15 seconds, then you carry on) or **YOU'RE OUT** (one hit ends your race).
- **Mode:** **NORMAL**, **ZEN** or **SPRINT**.
  - **ZEN** (alone only): no clock and no losing. A hit is counted, but never locks the panel or puts you out, whatever **ON A HIT** says. The result says cleared only once the field is clear, and keeps no time.
  - **SPRINT**: a Small field in 90 seconds, with a countdown. Run out and the game ends unsolved (**TIME'S UP**). At a table, the race ends with no winner. A hit still costs what **ON A HIT** says.
  - A result from a mode other than normal records its mode and does not count towards best times. **TODAY'S FIELD** is always played in normal mode.
- **Sizes unlock as you clear** (playing alone): Medium opens after 3 Small clears, Large after 3 Medium. A locked size shows a lock and a bar of your progress. Clears in any mode count. A size you have played before is never locked, nor are the ones below it. A table can pick any size. **Unlock all sizes** at the bottom of the setup opens them all. Progress is kept on this device.
- **TODAY'S FIELD** is the same for everyone that day at that size. **NEW FIELD** deals a fresh one.

## How to play
- Every field starts with a safe area already open, the same for every racer, so your first move is never a guess.
- An open plate's number counts the charges in the up to eight plates touching it, diagonals included. A blank plate has none, and everything round it opens by itself.
- **Probe** a plate you know is safe. **Tag** a plate you know hides a charge, so you don't probe it by mistake. Tags are only reminders, and you don't need them to win.
- Every field can be cleared by reasoning from the numbers alone. The game checks each field before it deals one. In the rare case it can't find one in time, it deals the closest and says so under the field.
- **CHARGES** at the top counts the charges minus your tags.
- Bars at the top show how much of the field each racer has cleared.
- Bots read the numbers the same way and probe one plate every few seconds. They are slower on bigger fields and when a step needs more thought.

## Winning
- The first to open every safe plate wins. Tags aren't needed.
- Everyone else is placed by how much they cleared. At the same amount, whoever got there first is placed higher. With YOU'RE OUT, racers still in are placed above those who are out.
- A player who leaves the party counts as out. If everyone is out, nobody wins.
- Alone, you see your time (**DEFUSED IN 1:42**), and your best time for each size is kept. With YOU'RE OUT, a hit ends the game: **BOOM**.

## Example
A 1 sits on the edge of the open area with only one shut plate touching it, so that plate is a charge: tag it. A 1 next to that one also touches the tagged plate, so its other shut plates are safe. Tap that 1 to open them all at once.

## Controls
- **Tap** a plate to probe it.
- **Small plates take two taps.** When the plates are smaller than a fingertip (under 44 px, as on a phone), the first tap marks a plate: it lifts, ringed. Tap it again to probe it. A tap on another plate moves the mark. Numbers work the same way. Zoom in until the plates are bigger and one tap is enough again.
- **Hold** a plate to tag it (or untag it). It sinks and fills while you hold.
- While the panel rearms after a hit you can still look around the field, but you can't probe or tag.
- **Tap a number** whose tags already match it to open every other plate round it. If a tag is wrong, that opens a charge.
- **PROBE / TAG** swaps what a tap does. In TAG mode the same taps (two on small plates) tag. A hold always does the other one.
- **Drag** to pan a field bigger than the screen. **Pinch**, **−** and **+**, or Ctrl and the mouse wheel zoom it.
- **Mouse:** right-click to tag.
- **Keyboard:** the arrow keys move, **Enter** or **Space** probes (or opens round a number), **F** tags, **M** swaps PROBE and TAG, **+** and **−** zoom, **0** fits the field.
