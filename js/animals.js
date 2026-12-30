// The twelve characters. Each owns a colour, which is also the ball colour. Moods: ok, happy, sad, shock, mad, smug.
const K = '#1a1430', W = '#fff';
const n = v => +v.toFixed(1);
function eyes(x1, x2, y, r, m) {
  const one = (x, s) => { // s: -1 left, 1 right
    if (m === 'happy' || m === 'smug' && s > 0) return `<path d="M${n(x - r * 1.3)} ${n(y + r * 0.6)}q${n(r * 1.3)} ${n(-r * 2.4)} ${n(r * 2.6)} 0" fill="none"/>`;
    if (m === 'shock') return `<circle cx="${x}" cy="${y}" r="${n(r * 1.9)}" fill="${W}"/><circle cx="${x}" cy="${y}" r="${n(r * 0.7)}" fill="${K}"/>`;
    const brow = m === 'mad' ? `<path d="M${n(x + s * r * 1.9)} ${n(y - r * 2.5)}L${n(x - s * r * 1.5)} ${n(y - r * 1.3)}" fill="none"/>` : m === 'sad' ? `<path d="M${n(x + s * r * 1.9)} ${n(y - r * 1.4)}L${n(x - s * r * 1.3)} ${n(y - r * 2.6)}" fill="none"/>` : '';
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${K}"/>${brow}`;
  };
  return one(x1, -1) + one(x2, 1);
}
function mouth(x, y, w, m) {
  if (m === 'happy') return `<path d="M${x - w} ${y}h${2 * w}q${-w * 0.2} ${n(w * 1.5)} ${-w} ${n(w * 1.5)}t${-w} ${n(-w * 1.5)}z" fill="#c8374a"/>`;
  if (m === 'shock') return `<ellipse cx="${x}" cy="${y + 4}" rx="${n(w * 0.55)}" ry="${n(w * 0.75)}" fill="#c8374a"/>`;
  if (m === 'sad') return `<path d="M${x - w} ${y + 6}q${w} ${-w} ${2 * w} 0" fill="none"/>`;
  if (m === 'mad') return `<path d="M${x - w} ${y + 4}l${n(w * 0.5)} -4 ${n(w * 0.5)} 4 ${n(w * 0.5)} -4 ${n(w * 0.5)} 4" fill="none"/>`;
  if (m === 'smug') return `<path d="M${n(x - w * 0.6)} ${y + 3}q${w} 4 ${n(w * 1.6)} -5" fill="none"/>`;
  return `<path d="M${x - w} ${y}q${w} ${w} ${2 * w} 0" fill="none"/>`;
}
const gear = {
  band: (c, y = 34) => `<path d="M15 ${y}q35-15 70 0l1 10q-36-15-72 0z" fill="${c}"/>`,
  cap: c => `<path d="M22 32q2-26 28-26t28 26q-28-10-56 0z" fill="${c}"/><path d="M50 27q28-1 44 13-22-2-44-6z" fill="${c}"/><circle cx="50" cy="6" r="3.5" fill="${c}"/>`,
  visor: c => `<path d="M16 34q34-16 68 0l-2-9q-32-13-64 0z" fill="${W}"/><path d="M10 40q40-22 80 0-40-9-80 0z" fill="${c}"/>`,
  beanie: c => `<path d="M20 34q0-30 30-30t30 30z" fill="${c}"/><rect x="16" y="28" width="68" height="11" rx="5" fill="${W}"/><circle cx="50" cy="2" r="7" fill="${W}"/>`,
  bow: c => `<path d="M50 90l-19-10v20zM50 90l19-10v20z" fill="${c}"/><circle cx="50" cy="90" r="5" fill="${c}"/>`,
  scarf: c => `<path d="M20 82q30 14 60 0l2 11q-32 14-64 0z" fill="${c}"/><path d="M62 92l12-3 5 16-13 3z" fill="${c}"/>`,
  bucket: c => `<path d="M28 30l5-24h34l5 24z" fill="${c}"/><path d="M12 38q8-12 38-12t38 12q-38-8-76 0z" fill="${c}"/>`,
  prop: c => `<path d="M24 32q0-24 26-24t26 24q-26-9-52 0z" fill="${c}"/><path d="M50 8v-7" fill="none"/><path d="M50 0q-12-8-22-2 10 6 22 2zM50 0q12 8 22 2-10-6-22-2z" fill="${W}"/>`,
  glasses: c => `<path d="M42 48h16" fill="none"/><circle cx="33" cy="48" r="13" fill="${W}8c" stroke="${c}" stroke-width="6"/><circle cx="67" cy="48" r="13" fill="${W}8c" stroke="${c}" stroke-width="6"/>`,
};
export const ANIMALS = [
  { id: 'fox', name: 'Fox', color: '#ff4f45', draw: (c, m) => `<path d="M20 48 16 8l25 17h18L84 8l-4 40c0 24-14 40-30 40S20 72 20 48z" fill="#f0762b"/><path d="M23 20l11 9-9 9zM77 20l-11 9 9 9z" fill="${K}"/><path d="M50 88c-13 0-23-11-28-27 11-2 20 4 28 13 8-9 17-15 28-13-5 16-15 27-28 27z" fill="${W}"/>${gear.band(c, 32)}${eyes(36, 64, 53, 4.6, m)}<ellipse cx="50" cy="71" rx="6" ry="4.5" fill="${K}"/>${mouth(50, 79, 6, m)}` },
  { id: 'duck', name: 'Duck', color: '#ffd21f', draw: (c, m) => `<path d="M18 50c0-24 14-38 32-38s32 14 32 38-14 38-32 38-32-14-32-38z" fill="#fff8e6"/><path d="M46 13q-4-12 6-13-2 6 6 5-6 4-4 8z" fill="#fff8e6"/>${eyes(35, 65, 44, 5, m)}<path d="M28 62q22-14 44 0 4 5-2 8-20 8-40 0-6-3-2-8z" fill="#ff9a2e"/>${m === 'happy' || m === 'shock' ? '<path d="M35 68q15 16 30 0z" fill="#c8374a"/>' : '<path d="M29 65q21 6 42 0" fill="none"/>'}${gear.bow(c)}` },
  { id: 'frog', name: 'Frog', color: '#35c759', draw: (c, m) => `<circle cx="29" cy="26" r="16" fill="#7bd05a"/><circle cx="71" cy="26" r="16" fill="#7bd05a"/><path d="M10 56c0-20 18-30 40-30s40 10 40 30-18 31-40 31S10 76 10 56z" fill="#7bd05a"/><circle cx="29" cy="25" r="10" fill="${W}"/><circle cx="71" cy="25" r="10" fill="${W}"/>${eyes(29, 71, 26, 4.5, m === 'shock' ? 'ok' : m)}<circle cx="22" cy="60" r="5" fill="#ff9aa8" stroke="none"/><circle cx="78" cy="60" r="5" fill="#ff9aa8" stroke="none"/>${mouth(50, 60, 19, m === 'mad' ? 'mad' : m)}${gear.scarf(c)}` },
  { id: 'penguin', name: 'Penguin', color: '#3f74ff', draw: (c, m) => `<path d="M16 52c0-26 14-42 34-42s34 16 34 42-14 36-34 36-34-10-34-36z" fill="#2c3150"/><path d="M50 40c-5-9-24-8-24 12 0 18 10 30 24 30s24-12 24-30c0-20-19-21-24-12z" fill="${W}"/>${eyes(38, 62, 52, 4.8, m)}<path d="M42 62h16l-8 11z" fill="#ff9a2e"/>${m === 'happy' || m === 'shock' ? mouth(50, 74, 5, m) : ''}${gear.beanie(c)}` },
  { id: 'pig', name: 'Pig', color: '#ff6fc4', draw: (c, m) => `<path d="M20 34 15 10l24 9zM80 34l5-24-24 9z" fill="#f58ea6"/><path d="M14 52c0-22 16-36 36-36s36 14 36 36-16 35-36 35-36-13-36-35z" fill="#ffb3c4"/>${eyes(32, 68, 47, 4.6, m)}<ellipse cx="50" cy="61" rx="15" ry="11" fill="#f58ea6"/><ellipse cx="44" cy="61" rx="2.5" ry="4" fill="${K}" stroke="none"/><ellipse cx="56" cy="61" rx="2.5" ry="4" fill="${K}" stroke="none"/>${mouth(50, 76, 7, m)}${gear.prop(c)}` },
  { id: 'owl', name: 'Owl', color: '#ff9422', draw: (c, m) => `<path d="M18 14l17 9h30l17-9 4 38c0 22-16 35-36 35S14 74 14 52z" fill="#8a6242"/><circle cx="34" cy="48" r="17" fill="#f6e7c8"/><circle cx="66" cy="48" r="17" fill="#f6e7c8"/>${eyes(35, 65, 49, 6.5, m)}<path d="M50 55l-7 8 7 10 7-10z" fill="#ffb01f"/>${gear.bow(c)}` },
  { id: 'cat', name: 'Cat', color: '#a45bff', draw: (c, m) => `<path d="M18 46 16 10l22 14h24l22-14-2 36c3 24-12 42-32 42S15 70 18 46z" fill="#6d7391"/><path d="M23 21l10 7-9 9zM77 21l-10 7 9 9z" fill="#ffb3c4"/>${eyes(35, 65, 51, 5, m)}<path d="M45 62h10l-5 6z" fill="#ffb3c4"/>${mouth(50, 73, 7, m)}<path d="M8 58l16 3M8 70l16-2M92 58l-16 3M92 70l-16-2" fill="none"/>${gear.bow(c)}` },
  { id: 'bear', name: 'Bear', color: '#17cfc4', draw: (c, m) => `<circle cx="22" cy="24" r="13" fill="#a56a3a"/><circle cx="78" cy="24" r="13" fill="#a56a3a"/><path d="M14 52c0-24 16-38 36-38s36 14 36 38-16 36-36 36-36-12-36-36z" fill="#a56a3a"/><ellipse cx="50" cy="66" rx="18" ry="15" fill="#e8c79a"/>${eyes(33, 67, 48, 4.8, m)}<ellipse cx="50" cy="59" rx="7" ry="5" fill="${K}"/>${mouth(50, 70, 7, m)}${gear.cap(c)}` },
  { id: 'rabbit', name: 'Rabbit', color: '#4cc3ff', draw: (c, m) => `<path d="M30 30C18 8 22-12 32-12s14 20 12 40zM70 30C82 8 78-12 68-12s-14 20-12 40z" fill="#efe9f7"/><path d="M33 18c-5-12-3-22 0-22s6 12 5 24zM67 18c5-12 3-22 0-22s-6 12-5 24z" fill="#ffb3c4" stroke="none"/><path d="M16 56c0-22 16-32 34-32s34 10 34 32-16 32-34 32-34-10-34-32z" fill="#efe9f7"/>${eyes(35, 65, 53, 4.8, m)}<path d="M45 62h10l-5 6z" fill="#ff8fa6"/>${m === 'ok' || m === 'smug' ? `<path d="M45 72h10v9h-10zM50 72v9" fill="${W}"/>` : mouth(50, 73, 7, m)}${gear.band(c, 34)}` },
  { id: 'panda', name: 'Panda', color: '#a8e32b', draw: (c, m) => `<circle cx="20" cy="24" r="13" fill="#2c3150"/><circle cx="80" cy="24" r="13" fill="#2c3150"/><path d="M12 52c0-24 17-38 38-38s38 14 38 38-17 36-38 36-38-12-38-36z" fill="${W}"/><ellipse cx="32" cy="50" rx="12" ry="14" fill="#2c3150" transform="rotate(20 32 50)"/><ellipse cx="68" cy="50" rx="12" ry="14" fill="#2c3150" transform="rotate(-20 68 50)"/><circle cx="33" cy="49" r="7.5" fill="${W}" stroke="none"/><circle cx="67" cy="49" r="7.5" fill="${W}" stroke="none"/>${eyes(33, 67, 50, 3.8, m === 'shock' ? 'ok' : m)}<ellipse cx="50" cy="65" rx="6" ry="4" fill="${K}"/>${mouth(50, 73, 7, m)}${gear.bucket(c)}` },
  { id: 'koala', name: 'Koala', color: '#f4f4f4', draw: (c, m) => `<circle cx="16" cy="34" r="18" fill="#93a0b5"/><circle cx="84" cy="34" r="18" fill="#93a0b5"/><circle cx="16" cy="35" r="9" fill="#ffd0da" stroke="none"/><circle cx="84" cy="35" r="9" fill="#ffd0da" stroke="none"/><path d="M18 52c0-24 14-36 32-36s32 12 32 36-14 36-32 36-32-12-32-36z" fill="#aab6c9"/>${eyes(33, 67, 48, 4.6, m)}<rect x="42" y="50" width="16" height="22" rx="8" fill="${K}"/>${mouth(50, 77, 6, m)}${gear.scarf(c)}` },
  { id: 'raccoon', name: 'Raccoon', color: '#d9a066', draw: (c, m) => `<path d="M20 40 14 12l24 9zM80 40l6-28-24 9z" fill="#6b7080"/><path d="M12 54c4-24 18-36 38-36s34 12 38 36c-4 20-18 34-38 34S16 74 12 54z" fill="#9aa0b0"/><path d="M12 54c8-14 24-16 38-4 14-12 30-10 38 4-8 14-28 16-38 6-10 10-30 8-38-6z" fill="#2c3150"/><circle cx="34" cy="52" r="7.5" fill="${W}" stroke="none"/><circle cx="66" cy="52" r="7.5" fill="${W}" stroke="none"/>${eyes(34, 66, 53, 3.8, m === 'shock' ? 'ok' : m)}<path d="M50 88c-9 0-15-7-15-14s7-11 15-11 15 4 15 11-6 14-15 14z" fill="${W}"/><ellipse cx="50" cy="68" rx="6" ry="4.5" fill="${K}"/>${mouth(50, 76, 6, m)}${gear.cap(c)}` },
];
export const animal = id => ANIMALS.find(a => a.id === id) || ANIMALS[0];
// a sticker: the drawing twice, first as a fat white outline
export function head(id, mood = 'ok', size = '1em') {
  const a = animal(id), d = a.draw(a.color, mood), vb = '-10 -20 120 132';
  return `<svg class="head" viewBox="${vb}" style="width:${size};height:auto" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="#fff" stroke="#fff" stroke-width="15" stroke-linejoin="round" stroke-linecap="round">${d.replace(/ stroke="[^"]*"| stroke-width="[^"]*"/g, '')}</g><g stroke="${K}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${d}</g></svg>`;
}
export const REACTIONS = [['Nice!', 'happy'], ['No pressure', 'smug'], ['What?!', 'shock'], ['Ugh', 'sad'], ['Oh come on', 'mad'], ['Ha ha', 'happy']];
