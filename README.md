# Joyride City

A pixel-art 3D driving game for the browser. Explore a British town with AI traffic, traffic lights, a roundabout and pedestrians. Drive 144 vehicles and paint variants, drift with the handbrake, crash and wreck things, get out and hijack any car.

Open `index.html` in a browser (landscape, touch controls on mobile). Keyboard controls are arrows/WASD to drive, Space for the handbrake, F to get in/out, Q/E to swap vehicles, G for the garage, and H to honk. Find the Kestrel RS, Tsukimi GT and Aokaze R under **Imports** in the garage.

Find the Fellrunner Rally, Ironwood V8, Peregrine S and 2000 Audi TT quattro Coupé under **Cars**, and the Komame Kei Pickup under **Trucks**.

The Nissan Qashqai (J12), Volvo XC90 (second generation), and Citroën Xsara Picasso are also in **Cars**. The TT is modeled to 4,041 × 1,764 × 1,346 mm with a 2,428 mm quattro wheelbase ([specifications and reference photos](https://en.wikipedia.org/wiki/Audi_TT)).

Built with three.js and cannon-es. Rebuild the Blender fleet and the standalone game page from the repository root:

```sh
blender --background --python-exit-code 1 --python fleet/fleet.py
python3 src/build.py
```

### Threads clothing shop

Get out of your car and walk to Threads. Use **F** or the on-screen action button at the door and at each display. Select an item to preview it, then buy or wear it to apply it. Your outfit, purchases and balance are saved in the browser.

To add an item, add a record in `src/wardrobe.js` with a unique ID, category, name, price, style, colour and accent. Reuse a style for a new colourway or extend the corresponding garment builder for a new shape. The rack, fitting preview and walking character share those builders. Keep existing IDs stable so saved outfits still load, then run `python3 src/build.py`.

### Tipton Recovery

Press **J** or tap **Jobs** to open dispatch. Accept a call, follow the marker to the signed recovery bay at Fleet Depot, and stop to collect the loaner truck. Line up the rear of the truck with the stranded car and stop with room for the ramp. Press **J** or tap **Winch car** to lower the flatbed and roll the car aboard. Once the bed is level, drive back to the bay to deliver it. Calls rotate through four locations and vehicles with different payouts.

The same wallet pays for clothes at Threads and £25 repairs at the recovery bay. Jobs, payouts and outfits survive a reload. **R** still puts a stuck vehicle back on the road. For vehicle damage, stop in the bay and select **Repair**.

### Tipton Career

Start with the pickup in **My Garage**. Press **J** or visit Mags at the Fleet Depot desk to begin the opening chapter. Complete recovery, the workshop parts run and the first taxi fare to unlock repeatable work. Press **B** for the route map and **G** for My Garage and Free Drive. Buy and repaint personal cars at Fleet Depot using your shared wallet.

### Street activity

A witnessed theft or serious collision can draw police attention. If the police lose sight of you, wait out the search. Stop close to the patrol and use **X** or **Pull over** to pay a fine. After the opening chapter, look in Dispatch for roadside incidents alongside the regular jobs.

### Around town

Visit Ravi at **Hurst Works** for a showroom and workshop runs, or Jo at **Canal Cup** for café work. Both are shown on the town map. Finish the opening chapter to unlock their jobs and the two timed checkpoint courses at Fleet Depot. Best times save in the browser. Street lamps come on in the evening and traffic thins out overnight.

### After Hours

After completing the opening career chapter, visit Jo at Canal Cup and choose **Give Nina a lift**. Meet Nina at Castle Hill and take her to the Lock & Key. Choose between recovering her car for Mags or taking a late fare, then return to Jo to hear what happened to the call you passed up. The rides, recovery and choice use the normal saved job checkpoints.

### Tipton crews and combat

Find the **Canal Rooks** or **Foundry Rats** on the **B** map. Approach the marker on foot and use **F** or **Talk** to join a crew. Win its turf challenge, then return to your contact for cash and reputation. Joining unlocks the sidearm, and the scattergun is available at 1 rep.

On foot, use **C** or tap the weapon button to cycle equipment. Hold **Z** or the **Punch / Fire** button to attack with aim assist against nearby rivals. Empty magazines reload automatically. Witnesses can report weapon use to police.

### Writing missions

Add one JSON file under `missions/`, then run `python3 src/build.py`. Use `market-fare.json` for a repeatable job and `after-hours.json` for a story with choices and different dialogue at the end. The game embeds the files in `index.html`.

- Define an `offer` at `dispatch`, `cafe` or `workshop`. Use `after: "chapter"` to unlock it after the intro, or omit `after` for immediate availability. Set `repeatable: true` for jobs that come back after completion.
- Use named `locations` for town coordinates `[x, z]`. A step can be a `ride` or `haul` with a pickup and drop-off, a `recover` with a vehicle and location, a `drive` to a stop, a `talk` at a venue, or a `choice` with buttons that point to different next steps.
- Set `next` to advance after a step. Omit it to finish. A cancelled ride, recovery or drive step can use `cancel` to return to a named step. Add `pay` to the step that earns the reward, once.
- Set `offer.requires.mission` to unlock after a story mission. Add `choice` and `option` under `requires` to require a particular decision.
- Keep published mission, step, route, call and choice IDs stable. Those IDs connect existing saves to your content. The build checks for duplicates, missing locations, invalid branches, repeat loops and unreachable steps before writing the game.

### Street market

Talk to Kit of the Canal Rooks or Red of the Foundry Rats and choose **Browse market**. The fictional goods have different prices at each contact. Check what the other contact will pay, choose a quantity, and trade with your shared wallet. Each contact has limited stock and demand. Prices refresh after roughly 100 seconds of free roam, and your bag holds 12 units. Your inventory and current prices survive a reload. Settling a police pursuit confiscates everything in your bag.

### Toll End Safehouse

Find **Toll End Safehouse** on the map. Enter on foot with **F** or **Enter**, then use the desk to save, rest or change into clothes you own. The stash holds **48 units** and your bag still holds **12**. Police stops take only what you carry. **Save game** sets a home checkpoint in this browser. Vehicle jobs keep their own restart checkpoints and take priority when you reload.

### Crossing the Canal

Finish the opening career chapter and find **Kit at the Canal Rooks’ towpath post**. Recover the estate to Fleet Depot, decide who should get it, and make the handoff. Your choice determines the repeatable work you can take afterwards. The chapter can be completed without fighting.

Press **L** or tap **Log** to check your current objective and completed story choices. You can also open the journal from the safehouse desk. **B** or **Map** opens the town map, with a legend for jobs, crew contacts, shops, the depot, and home.

Drag the map to pan, pinch or use **+** and **−** to zoom, and tap or click to place a waypoint. With the map focused, use the arrow keys to pan and **Enter** to place a waypoint at the center. Personal waypoints save in the browser and take priority in driving directions until you clear them. The city pauses while the map is open. Touch devices start at 180p and can change rendering resolution with **Pixels**.

### Beyond the Canal

Drive east over either canal bridge to **East Docks**, south across Bilston Road to **Crown Market**, or take Beacon Road up to **Beacon Moor**. Open **Map** and zoom out to see all four districts. At street zoom, place a waypoint and follow the road route across district boundaries.

After *Crossing the Canal*, open **Jobs** and accept **Across the Wharf**. The six missions introduce Ellis at the docks, Nina at Crown Taxi Rank, and Isha at Beacon Quarry. Finish **On the Meter** for access to the Market Flat, including the shared stash, wardrobe, and home checkpoint. **Crown Threads** is open in free roam and shares your clothing inventory with Threads.

The districts offer recovery, freight, fares, and the Beacon Hillclimb. The final story choice unlocks either the repeatable Quarry Freight Contract or the Waterfront Taxi Contract. Find the hillclimb under **Jobs** after **The Quarry Road** and drive to the start marker.

District roads, lots, and map labels live in `src/city_layout.json`. Keep published locations stable so old jobs and waypoints remain valid. The road graph feeds traffic, reset points, and navigation. The game activates nearby terrain and collision tiles and keeps ground under active job vehicles. It uses a fixed traffic budget and draws the city map independently of the 3D scene.
