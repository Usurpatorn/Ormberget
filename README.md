# Ormberget

3D-skidspel för mobilens webbläsare, inspirerat av Ormbergsbacken i Luleå. Three.js, inget byggsteg, inga externa resurser.

## Styrning

| | Mobil | Tangentbord |
|---|---|---|
| Svänga | Dra med vänster tumme | ← → |
| Extra höjd | Håll höger tumme, släpp vid kanten | Mellanslag |
| Backflip / frontflip | Svep ↓ / ↑ i luften | ↓ / ↑ |
| 360 | Svep → eller ← | → ← |
| Cork / Misty | Svep snett nedåt / snett uppåt | C X / V Z |
| Grabbar | Svep och håll kvar fingret | Mellanslag F G H J K |
| Stilar | Håll vänster tumme i luften, dra åt ett håll | W A S D Q |
| Byta slide på rail | Svep | Pilar |
| Börja om | Knappen uppe till höger | R |

Ett svep är ett helt varv. Svep igen för dubbla, tripplar och mer. Rotationen anpassas så att den hinner klart före landning, men tar du för många kraschar du. Fyll flow-mätaren för dubbla poäng. En länk med `?slag=12345` blir en utmaning.

## Köra lokalt

`python3 -m http.server` i den här mappen, öppna sedan http://localhost:8000. Det går inte att öppna `index.html` direkt som fil.

## Filer

- `src/terrain.js` backens form, `src/physics.js` åkning, trick och poäng (båda utan grafikberoende)
- `src/tricks.js` trickkatalog och trickbok
- `src/world.js` miljö och ljus, `src/skier.js` åkarens rörelser, `src/fx.js` snö och spår
- `blender/make_models.py` bygger `models/models.glb`: `pip install bpy && python3 blender/make_models.py`
- `vendor/three/` Three.js r188 (MIT)
