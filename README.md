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
