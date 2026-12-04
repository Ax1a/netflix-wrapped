// Generates public/sample/after-credits-sample.csv: a deterministic, invented viewing history.
// Every title is made up for this project. Dates use the M/D/YY style of the quick export.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let seed = 20261204;
const rand = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const films = [
  'The Quiet Lighthouse',
  'Velvet Static',
  'Marrow Street',
  'Kite Season',
  "The Cartographer's Dog",
  'Ninety Lanterns',
  'Small Hours in Lisbon',
  'Paper Moons',
  'A Field of Tin Birds',
  'The Last Matinee',
  'Glasshouse Weather',
  'Orchard at Midnight',
  'Saltwater Choir',
  'Thirteen Bridges',
  'The Borrowed Coat',
];
const series = [
  { name: 'Harbor Lights', marker: 'Season 1', episodes: ['Fog', 'The Pier', 'Low Tide', 'Signal Fires', 'Undertow', 'Dawn Watch', 'The Keeper', 'Homeward'] },
  { name: 'Harbor Lights', marker: 'Season 2', episodes: ['New Moorings', 'Gull Weather', 'The Ferry', 'Breakwater', 'Lantern Night', 'Spring Tide'] },
  { name: 'The Sunday Bakers', marker: 'Limited Series', episodes: ['Episode 1', 'Episode 2', 'Episode 3', 'Episode 4', 'Episode 5'] },
  { name: 'Northline', marker: 'Part 1', episodes: ['Departure', 'Whiteout', 'Junction', 'The Long Siding'] },
  { name: 'Rooftop Gardeners', marker: 'Season 3', episodes: ['Seedlings', 'Heatwave', 'Night Bloom', 'Compost Kings', 'First Frost', 'Harvest Supper', 'Winter Beds'] },
];

const rows = [];
const add = (title, y, m, d) => rows.push([title, `${m}/${d}/${String(y).slice(2)}`, y * 10000 + m * 100 + d]);

// 2026, January through late November, with a summer binge and a long autumn streak.
const queue = series.flatMap((s) => s.episodes.map((e) => `${s.name}: ${s.marker}: ${e}`));
let q = 0;
for (let m = 1; m <= 11; m++) {
  const days = new Date(Date.UTC(2026, m, 0)).getUTCDate();
  for (let d = 1; d <= days; d++) {
    if (m === 11 && d > 28) break;
    const streak = m === 10 && d >= 8 && d <= 18;
    const chance = streak ? 1 : m === 7 || m === 8 ? 0.62 : m === 2 ? 0.25 : 0.42;
    if (rand() > chance) continue;
    const count = 1 + (rand() < 0.35 ? 1 : 0) + (rand() < 0.12 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      if (q < queue.length && rand() < 0.55) add(queue[q++], 2026, m, d);
      else add(rand() < 0.22 ? 'The Quiet Lighthouse' : pick(films), 2026, m, d);
    }
  }
}
// A few entries from late 2025 so the year picker has a choice.
for (const [m, d, t] of [
  [11, 2, 'Velvet Static'],
  [11, 15, 'The Last Matinee'],
  [12, 1, 'Paper Moons'],
  [12, 24, 'Orchard at Midnight'],
  [12, 25, 'Orchard at Midnight'],
  [12, 31, 'The Quiet Lighthouse'],
]) add(t, 2025, m, d);

// Newest first, like the export.
rows.sort((a, b) => b[2] - a[2]);
const csv = ['Title,Date', ...rows.map(([t, d]) => `"${t.replaceAll('"', '""')}","${d}"`)].join('\n') + '\n';
const out = join(root, 'public', 'sample', 'after-credits-sample.csv');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, csv);
console.log(`Wrote ${rows.length} rows to ${out}`);
