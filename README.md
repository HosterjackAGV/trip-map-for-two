# Trip map for two

A trip map for two people. You choose what to do in a city, the day rearranges itself around your choices, and the map takes you there on foot, by tram or by metro. It runs in the browser, works offline after the first visit and needs no server of its own.

It is a personal, non-commercial project. The code is here because the timetable service it uses asks for open source, and because parts of it may help somebody else. There is no public demo: the app is meant to be published encrypted and opened only by the two people it was made for.

## What is in it

- **A planner** (`app/engine.js`) that fits stops, opening hours, walking and public transport into a day, moves things when you change your mind and says what does not fit.
- **A 3D map** (`app/scene.js`, `app/stage.js`) on MapLibre GL, with terrain, buildings, trams running on the timetable and light that follows the real sun.
- **A street view built from open data** (`app/strada*.js`, `app/city-worker.js`): façades, shop fronts, traffic that obeys one-way streets and lights, weather from the forecast. It is a reconstruction, not photographs of the street. No imagery from commercial street-level services is used.
- **Turn by turn guidance** (`app/guide.js`, `app/live.js`) with live departures and delays.
- **Two phones that talk to each other** (`app/sync.js`): encrypted messages over public Nostr relays, and changes to the plan that wait for the other person's approval.
- **An encrypted site** (`tools/cassaforte.mjs`, `app/accesso.js`): every file is encrypted with AES-GCM, the key lives in a passkey on each phone, and an invitation registers one phone and then stops working.
- **Nearby services** (`app/servizi.js`): toilets, cash machines, pharmacies and so on, with opening hours.

Comments and file names are mostly in Italian.
- **Spoken directions** (`app/voce.js`): short recorded clips played one after the other, read from `app/voci/`. The recordings are not in this repository; without them the directions stay on screen.

## Building it

You need Node 22 and Python 3.13. No packages are installed for the app itself.

1. Write your content in a folder with `places.json`, `plan.json`, `pack.json` and `travel.json`. The checks in `tools/build.mjs` say what is missing.
2. Create the data files from public sources with the scripts in `tools/` (streets, buildings, terrain, timetable, services, signs, materials). They are not in this repository because of their size and because each one has its own licence, see `CREDITS.md`.
3. `node tools/build.mjs CONTENT app`
4. `node tools/cassaforte.mjs app OUTPUT` writes the encrypted site. Publish only that folder.

## Being a good guest

The app calls volunteer-run services. It asks for few connections, remembers the answers, slows down when it is told to and shows the sources to the user. If you run your own copy, use your own name and contact in the requests and read the usage policies of [Transitous](https://transitous.org/api/), [OSRM by FOSSGIS](https://routing.openstreetmap.de/about.html), [OpenFreeMap](https://openfreemap.org) and [Open-Meteo](https://open-meteo.com/en/terms).

## Contact

If you run one of the services this app calls and something about its requests bothers you, please open an issue here.

## Licence

The code is under the MIT licence, see `LICENSE`. Data, fonts, models, pictures and libraries keep their own licences, listed in `CREDITS.md`. Shop names and logos belong to their owners.
