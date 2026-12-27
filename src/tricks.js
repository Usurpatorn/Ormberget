// Trickkatalog, delas av fysik, input och trickbok.
// Riktningar räknas medurs från höger: 0 →, 1 ↘, 2 ↓, 3 ↙, 4 ←, 5 ↖, 6 ↑, 7 ↗
export const ROT = [
  { k: 'spin', f: 0, s: 1 }, { k: 'cork', f: 1, s: 1 }, { k: 'back', f: 1, s: 0 }, { k: 'cork', f: 1, s: -1 },
  { k: 'spin', f: 0, s: -1 }, { k: 'misty', f: -1, s: -1 }, { k: 'front', f: -1, s: 0 }, { k: 'misty', f: -1, s: 1 },
];
export const PTS = { spin: 400, back: 500, front: 550, cork: 900, misty: 1000 };
const N = ['', '', 'Dubbel ', 'Trippel ', 'Fyrdubbel ', 'Femdubbel ', 'Sexdubbel ', 'Sjudubbel '];
export const rotName = (k, n) => k === 'spin' ? String(360 * n) : (N[n] ?? n + '× ') + { back: 'Backflip', front: 'Frontflip', cork: 'Cork ' + 360 * n, misty: 'Misty ' + 360 * n }[k];
// Grabbar: svep med höger tumme och håll kvar. Stilar: håll vänster tumme i luften.
export const GRABS = ['Mute', 'Truckdriver', 'Tail grab', 'Truckdriver', 'Japan', 'Safety', 'Nose grab', 'Safety'];
export const GRAB_STILL = 'Safety';
export const STYLES = ['Iron Cross', 'Iron Cross', 'Backscratcher', 'Daffy', 'Daffy', 'Daffy', 'Superman', 'Iron Cross'];
export const STYLE_STILL = 'Spread Eagle';
export const SLIDES = ['Boardslide', 'Tailpress', 'Tailpress', 'Tailpress', 'Boardslide', 'Nosepress', 'Nosepress', 'Nosepress'];

export const BOOK = [
  ['Rotationer', 'Svep höger tumme i luften. Svep igen för dubbel, trippel och mer.', [
    ['Backflip', '↓'], ['Dubbel Backflip', '↓ ↓'], ['Trippel Backflip', '↓ ↓ ↓'], ['Frontflip', '↑'], ['Dubbel Frontflip', '↑ ↑'], ['Trippel Frontflip', '↑ ↑ ↑'],
    ['360', '→'], ['720', '→ →'], ['1080', '→ → →'], ['1440', '→ → → →'], ['Cork 360', '↘'], ['Dubbel Cork 720', '↘ ↘'], ['Trippel Cork 1080', '↘ ↘ ↘'], ['Misty 360', '↗'], ['Dubbel Misty 720', '↗ ↗'], ['Trippel Misty 1080', '↗ ↗ ↗']]],
  ['Grabbar', 'Svep med höger tumme och håll kvar fingret.', [['Safety', 'håll still'], ['Mute', '→ håll'], ['Japan', '← håll'], ['Tail grab', '↓ håll'], ['Nose grab', '↑ håll'], ['Truckdriver', '↘ håll']]],
  ['Stilar', 'Håll vänster tumme i luften, dra åt ett håll.', [['Spread Eagle', 'håll still'], ['Daffy', '←'], ['Iron Cross', '→'], ['Backscratcher', '↓'], ['Superman', '↑']]],
  ['Rail och box', 'Svep höger tumme när du glider.', [['50-50', 'bara glid'], ['Boardslide', '→'], ['Tailpress', '↓'], ['Nosepress', '↑']]],
];
export const BOOK_N = BOOK.reduce((a, g) => a + g[2].length, 0);
