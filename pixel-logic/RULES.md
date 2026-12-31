# Pixel Logic

A grid of empty cells hides a picture. The numbers beside each row and above each column tell you how the cells in that line are filled. Work them out, fill them in, and the picture appears. Everyone races on the same puzzle, and the first to finish wins. Bots can join the race, or you can play alone against the clock.

## Setting up
- The host picks before the first game. PLAY AGAIN deals a new puzzle at once on the same choices. At the end the host sees **Next game: … · CHANGE** to pick the next one.
- **Size:** **5×5**, **10×10** or **15×15**. The 15×15 is bigger than a phone's screen, so you pan and zoom it.
- **Mistakes:** **SHOWN IN RED** (the default: a wrong cell turns red and you carry on) or **+10 S** (a wrong cell is put right for you and your sheet locks for 10 seconds).
- **TODAY'S PUZZLE** is the same for everyone that day at that size (the day by the host's clock). **NEW PUZZLE** deals a fresh one.

## How to play
- Each number is a run of filled cells in that row or column, in order, with at least one empty cell between two runs. **3 1** in a row of five is three filled, a gap, then one: `■■■□■`.
- A row or column with no numbers (shown as **0**) is all empty.
- **Fill** the cells you know are in the picture. **Cross** the cells you know are empty, so you remember. Crosses are only reminders: you win by filling every cell of the picture and no other.
- A clue goes grey once its line is filled to match it.
- Every puzzle has exactly one answer, and you can always reach it by reading one row or column at a time. The game checks each puzzle before it deals one. In the rare case it can't find one in time, it gives you a few cells (given filled cells are grey, given empty ones crossed; you can't change them) and says so under the sheet.
- The small picture in the corner shows what you have filled so far.
- Bars at the top show how much of the picture each racer has filled. Bots read the clues one line at a time, as you would, and fill a run every few seconds.

## Winning
- The first to fill the whole picture, with no wrong cell, wins.
- Everyone else is placed by how much of the picture they filled (wrong cells count against it). At the same amount, whoever got there first is placed higher. A player who leaves the party is placed last.
- Alone, you see your time (**SOLVED IN 2:41**), and your best time for each size is kept.
- At the end, **SEE THE BOARD** shows the whole picture: cells you missed are faint, wrong ones red.

## Example
A row of five with the clue **4**: the run starts in the first or second cell, so the middle three are filled either way. Fill them. If its column says the first cell is empty, cross it, and the row is settled: `□■■■■`.

## Controls
- **Drag** along a row or column to fill a run. The run shows before you let go, with its length by your finger. Starting on a filled cell takes the fills off instead.
- **Changed your mind?** Slide off the sheet before you let go (it says CANCEL), or drag back to the cell you started on: nothing goes down. A hold works the same way.
- **Tap** a cell to fill it (or take its fill off).
- **Small cells take two taps.** When cells are smaller than a fingertip (under 44 px, as on a phone at 10×10 and 15×15), the first tap marks a cell and lights its row and column. Tap it again to fill it. A tap on another cell moves the mark. Drags need no second tap.
- **Hold** a cell to cross it (or take its cross off). Hold, then drag, to cross a run.
- **FILL / CROSS** switches what a tap or a drag puts down. A hold always does the other one.
- While your sheet is locked after a mistake you can still look around it, but you can't fill or cross.
- **Two fingers** pinch and pan a sheet bigger than the screen, and so does a drag that starts on the numbers. **−** and **+**, or Ctrl and the mouse wheel, zoom it.
- **Mouse:** right-click (or right-drag) to cross.
- **Keyboard:** the arrow keys move, **Enter** or **Space** puts down the switch's mark, **F** fills, **X** crosses, **M** switches FILL and CROSS, **+** and **−** zoom, **0** fits the sheet.

## Your gallery and your ghost
- **GALLERY** on the setup shows every picture you have solved on this phone, alone or in a race, drawn small with the time it took, and "23 pictures". Tap one to see it large with its date. A picture is in it once (its first day, its best time). Only your own solves count, not a rival's. It is kept on this phone, as the picture's cells, and nowhere else.
- **Your ghost:** playing today's puzzle alone, a faint bar under the top shows how far along your best solve of this picture was at this time ("You best: ▓▓░░ 2:03"). If you have not solved this picture before, it shows your best daily of this size, named so ("Your best 10×10 daily"). Nothing shows until you have a solve, or on any other puzzle.
