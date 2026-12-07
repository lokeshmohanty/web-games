// draw-guess/draw-guess-words.js — Draw & Guess's words, in sets.
//
// Loaded before draw-guess-rules.js, which reads `globalThis.drawGuessWords`
// (the rules tests load both). Lokesh, 2026-12-07: the host picks the sets
// before the first game (as Undercover offers its categories); within the
// sets picked, no word comes round again until a set is spent (big
// categorised lists for long evenings).
//
// Every word must be something a family can draw and guess: a thing you
// could sketch in a minute, no brand names, nothing scary or rude. Short
// phrases are fine ("ice cream"): a guess is matched on its letters alone,
// so "icecream" and "Ice-Cream" both count. **No word may be in two sets**
// (draw-guess/test-draw-guess.mjs checks), so a set is spent on its own.
//
// `simple: true` marks the sets a first game starts with: the everyday ones.

(() => {
	const list = (s) => s.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
	globalThis.drawGuessWords = [
		{
			id: "animals",
			label: "Animals",
			simple: true,
			words: list(`cat, dog, fish, bird, cow, pig, horse, sheep, goat, duck, chicken, rabbit, mouse, rat, frog,
				snake, turtle, lizard, crocodile, elephant, giraffe, lion, tiger, zebra, monkey, gorilla, bear,
				panda, koala, kangaroo, camel, hippo, rhino, wolf, fox, deer, owl, eagle, parrot, penguin,
				flamingo, peacock, swan, bat, spider, ant, bee, butterfly, ladybug, snail, worm, octopus, crab,
				lobster, shark, whale, dolphin, jellyfish, starfish, seahorse, squirrel, hedgehog, beaver,
				raccoon, skunk, sloth, otter, seal, walrus, polar bear, caterpillar, dragonfly, mosquito,
				hamster, puppy, kitten, goldfish, moose, llama`),
		},
		{
			id: "food",
			label: "Food & drink",
			simple: true,
			words: list(`apple, banana, orange, grapes, strawberry, cherry, lemon, pear, pineapple, watermelon,
				coconut, peach, carrot, potato, tomato, onion, corn, broccoli, mushroom, pumpkin, pepper,
				cucumber, peas, bread, toast, sandwich, pizza, burger, hot dog, fries, noodles, spaghetti,
				rice, soup, salad, egg, cheese, butter, pancake, waffle, cake, cupcake, cookie, donut, pie,
				ice cream, lollipop, candy, chocolate, popcorn, pretzel, muffin, croissant, taco, sushi,
				milk, juice, tea, coffee, lemonade, honey, jam, cereal, yogurt, sausage, bacon, chicken leg,
				birthday cake, smoothie, avocado, kiwi, blueberry, grapefruit, cabbage, garlic, chilli`),
		},
		{
			id: "home",
			label: "Around the house",
			simple: true,
			words: list(`house, door, window, chair, table, bed, pillow, blanket, sofa, lamp, clock, mirror, sink,
				bath, shower, toilet, toothbrush, toothpaste, comb, soap, towel, cup, mug, plate, bowl, spoon,
				fork, knife, pan, kettle, teapot, oven, fridge, toaster, fan, television, remote, computer,
				phone, camera, book, pencil, pen, scissors, glue, paintbrush, key, lock, candle, vase,
				picture frame, rug, stairs, ladder, broom, bucket, mop, basket, box, bottle, jar, light bulb,
				plug, battery, umbrella, hat, shoe, sock, glove, scarf, shirt, dress, trousers, jacket,
				backpack, wallet, glasses, watch, ring, necklace, bell, teddy bear, doll, balloon`),
		},
		{
			id: "outdoors",
			label: "Nature & weather",
			simple: false,
			words: list(`sun, moon, star, cloud, rain, snow, snowman, rainbow, lightning, wind, tornado, volcano,
				mountain, hill, river, lake, waterfall, ocean, wave, beach, island, desert, cactus, forest,
				tree, palm tree, leaf, flower, rose, sunflower, tulip, grass, bush, log, rock,
				cave, sand, shell, puddle, icicle, iceberg, campfire, tent, fishing rod, garden, fence,
				bench, swing, slide, kite, bird nest, spider web, pond, bridge, path, field, farm, barn,
				windmill, scarecrow, sunrise, sunset, planet, comet, rocket, earth, globe,
				compass, map, acorn, pine cone, seed, vine, branch, nest`),
		},
		{
			id: "town",
			label: "Town & travel",
			simple: false,
			words: list(`car, bus, train, bike, motorbike, scooter, truck, tractor, taxi, ambulance, fire engine,
				police car, boat, ship, sailboat, submarine, plane, helicopter, hot air balloon, skateboard,
				traffic light, road, roundabout, petrol station, school, hospital, shop, castle, tower,
				lighthouse, church, museum, library, playground, park, zoo, airport, station, ticket,
				suitcase, passport, statue, fountain, street lamp, post box, mailbox, envelope, stamp,
				bank, coin, money, bin, crane, digger, cement mixer, tunnel, train track, parking meter,
				shopping cart, escalator, lift, wheel, steering wheel, anchor, parachute, canoe, raft,
				skyscraper, campervan, caravan, signpost, flag, crossing`),
		},
		{
			id: "play",
			label: "Sports & play",
			simple: false,
			words: list(`football, basketball, tennis, cricket, baseball, golf, hockey, bowling, swimming,
				diving, surfing, skiing, skating, cycling, running, jumping, dancing, boxing, karate,
				archery, fishing, climbing, juggling, yoga, trophy, medal, whistle, net, goal, cricket bat, racket,
				helmet, skipping rope, hula hoop, frisbee, yo-yo, dice, cards, chess, puzzle,
				sandcastle, swimming pool, trampoline, see-saw, roller coaster, carousel, drum, guitar,
				piano, violin, trumpet, flute, microphone, headphones, painting, drawing,
				singing, camping, picnic, party, present, fireworks, game controller, marbles, paper plane,
				snowball, sledge, pinata, bubble`),
		},
		{
			id: "fantasy",
			label: "Fantasy & fun",
			simple: false,
			words: list(`dragon, unicorn, mermaid, fairy, wizard, witch, ghost, monster, alien, robot, pirate,
				treasure, treasure map, crown, king, queen, princess, knight, sword, shield, magic,
				spell book, potion, broomstick, cauldron, superhero, cape, mask, ninja, cowboy, astronaut,
				spaceship, ufo, time machine, genie, troll, giant, elf, gnome, snow globe,
				crystal ball, castle gate, drawbridge, cupid, angel, halo,
				vampire, zombie, mummy, skeleton, pumpkin lantern, jack in the box, clown, circus, juggler,
				acrobat, puppet, kingdom, wand, flying carpet, haunted house, tooth fairy,
				easter egg, santa, reindeer, gingerbread man`),
		},
	];
})();
