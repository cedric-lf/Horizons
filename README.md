# Horizons — catalogue de voyages en design spatial

Un salon en 3D, des fenêtres flottantes qui ouvrent sur des destinations, et des paysages dans lesquels on entre.
Chaque scène est un panorama 360° **reconstruit en relief** (profondeur estimée par IA), animé avec des éléments 3D :
nuages qui dérivent, oiseaux, caravane, herbes et fleurs, eau, brume, braises, poussière dans les rayons du soleil.

## Publier sur GitHub Pages

1. Envoie **tout le contenu de ce dossier** à la racine d'un dépôt public (`index.html`, `css/`, `src/`, `assets/`…).
   Pas besoin des dossiers `tools/` et `source/` pour que le site marche (ils servent à refaire les images).
2. Settings → Pages → *Deploy from a branch* → `main` / `(root)`.
3. Le site est en ligne à `https://<ton-pseudo>.github.io/<nom-du-depot>/` (HTTPS, nécessaire pour le gyroscope et la caméra).

Aucune étape de compilation : ce sont des modules JavaScript standard ; three.js est chargé depuis un CDN.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `index.html`, `css/app.css` | page et interface (verre façon visionOS) |
| `src/config.js` | **le contenu** : activités, destinations, prix, points d'intérêt, effets par scène |
| `src/main.js` | application : état, caméra, entrée/sortie des fenêtres, rendu, interface |
| `src/core/assets.js` | chargement d'une scène (couleur, profondeur, masques) |
| `src/core/panoWorld.js` | le panorama en relief et son shader (eau, vent, lueurs, nuages, étoiles, lumière du salon) |
| `src/core/world.js` | une destination : scène, détails vivants, points d'intérêt, pas de sortie |
| `src/core/room.js` | le salon, ses rayons de soleil, les cartes-fenêtres |
| `src/core/sensors.js` | gyroscope et détection des pas |
| `src/effects/` | herbes et fleurs, particules, oiseaux et caravane, reflets du soleil, brume, rayons |
| `src/audio/sound.js` | ambiances sonores synthétisées |
| `src/ui/` | icônes (Lucide) et textures de texte |
| `assets/scenes/<id>/` | images préparées : `color.webp`, `sky.webp`, `depth.png`, `mask.png`, `meta.json` |
| `tools/` | préparation des images (voir plus bas) |

## Remplacer ou ajouter un panorama

Les images sources sont dans `source/` (panoramas équirectangulaires 2:1). Plus elles sont grandes, plus le rendu est net :
**4096×2048 ou plus** est recommandé.

```
pip install onnxruntime opencv-python-headless numpy
# modèle de profondeur (Depth Anything V2 small, licence Apache-2.0), une seule fois :
curl -L -o models/da_s.onnx https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits.onnx
python3 tools/bake.py              # toutes les scènes
python3 tools/bake.py dolomites    # une seule
```

`tools/bake.py` contient pour chaque scène les zones repérées sur l'image (eau, feuillage qui bouge au vent, lueurs,
objets à effacer). Si la composition d'une image change, ces zones et les points d'intérêt de `src/config.js`
(coordonnées u, v entre 0 et 1) sont à recaler.

## Réglages utiles

- `src/config.js` → `effects` : nombre de brins d'herbe, d'oiseaux, de particules… à baisser si un téléphone peine.
- `src/core/sensors.js` → `STEP_T` : sensibilité de la détection des pas (plus haut = pas plus franc).
- Ajouter `#capture` à l'adresse rend les captures d'écran possibles (pour les tests).

## Crédits

three.js (MIT) · icônes Lucide (ISC) · profondeur : Depth Anything V2 Small (Apache-2.0).
