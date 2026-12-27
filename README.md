# Ormberget

3D-skidspel för mobilens webbläsare, inspirerat av Ormbergsbacken i Luleå. Three.js, inget byggsteg, inga externa resurser.

## Styrning

| | Mobil | Tangentbord |
|---|---|---|
| Svänga | Dra med vänster tumme | ← → eller A D |
| Ladda och hoppa | Håll höger tumme, släpp vid kanten | Mellanslag |
| Backflip / frontflip | Dra höger tumme ner / upp i luften | ↓ / ↑ |
| 360 | Dra höger tumme i sidled i luften | ← → |
| Grab | Tryck med vänster tumme i luften | Mellanslag eller G |
| Börja om | Knappen uppe till höger | R |

Släpp rotationen strax före landning så söker sig åkaren upprätt. Olika trick på rad utan krasch höjer combon till ×5.

## Köra lokalt

`python3 -m http.server` i den här mappen, öppna sedan http://localhost:8000. Det går inte att öppna `index.html` direkt som fil.

## Filer

- `src/terrain.js` backens form, `src/physics.js` åkning, trick och poäng (båda utan grafikberoende)
- `src/world.js` miljö och ljus, `src/skier.js` åkarens rörelser, `src/fx.js` snö och spår
- `blender/make_models.py` bygger `models/models.glb`: `pip install bpy && python3 blender/make_models.py`
- `vendor/three/` Three.js r188 (MIT)
