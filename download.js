'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const PIXABAY_KEY = '56255793-d21463f915403eef80329e45b';
const PEXELS_KEY = 'E2h8sdTLAAUgmRUeuWh0iUlYIfugFEpW95lj5c7gxm4lGbBsPDcXxqlZ';

let TARGET_PER_NICHE = 300;
const MIN_WIDTH = 1280;
const BASE_DIR = 'F:/photo-base';

const NICHES = {
  barbershop: ['barbershop', 'barber shop', 'barber haircut', 'mens haircut'],
  salon: ['beauty salon', 'hair salon', 'nail salon', 'beauty parlor'],
  sto: ['car service', 'auto repair shop', 'car mechanic', 'auto service'],
  tire: ['tire shop', 'car tire', 'tire change', 'tire fitting'],
  dental: ['dental clinic', 'dentist', 'dental care', 'teeth treatment'],
  renovation: ['home renovation', 'apartment renovation', 'house repair', 'interior renovation'],
  furniture: ['furniture', 'modern furniture', 'living room furniture', 'wooden furniture'],
  fitness: ['fitness gym', 'gym workout', 'fitness training', 'gym interior'],
  vet: ['veterinary clinic', 'vet doctor', 'pet clinic', 'animal hospital'],
  bakery: ['bakery', 'bread bakery', 'pastry shop', 'fresh bread'],
  flowers: ['flower shop', 'florist', 'bouquet flowers', 'flower bouquet'],
  atelier: ['tailor shop', 'sewing atelier', 'dressmaker', 'tailor workshop'],
  cleaning: ['cleaning service', 'house cleaning', 'office cleaning', 'professional cleaning'],
  travel: ['travel agency', 'travel destination', 'vacation travel', 'tourism'],
  cafe: ['cafe interior', 'coffee shop', 'cafe coffee', 'cozy cafe']
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJSON(url, headers = {}, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.status === 429) {
        const wait = 5000 * attempt;
        console.log(`  ! rate limited, waiting ${wait}ms`);
        await sleep(wait);
        continue;
      }
      if (res.status >= 400 && res.status < 500) {
        // auth/bad-request errors don't recover by retrying
        throw new Error(`HTTP ${res.status} (no retry)`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (String(e.message).includes('(no retry)')) throw e;
      if (attempt === retries) throw e;
      await sleep(1000 * attempt);
    }
  }
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const tmp = dest + '.part';
    const file = fs.createWriteStream(tmp);
    let settled = false;
    file.on('error', (err) => done(err));
    const done = (err) => {
      if (settled) return;
      settled = true;
      file.close(() => {
        if (err) {
          fs.unlink(tmp, () => reject(err));
        } else {
          fs.rename(tmp, dest, (e) => (e ? reject(e) : resolve()));
        }
      });
    };
    const get = (u, redirects = 0) => {
      const req = https.get(u, { timeout: 30000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (redirects > 5) return done(new Error('too many redirects'));
          return get(res.headers.location, redirects + 1);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return done(new Error(`HTTP ${res.statusCode}`));
        }
        res.pipe(file);
        file.on('finish', () => done());
      });
      req.on('timeout', () => {
        req.destroy(new Error('timeout'));
      });
      req.on('error', done);
    };
    get(url);
  });
}

function progress(niche, current, target, source) {
  process.stdout.write(`\r  [${niche}] ${source}: ${current}/${target}      `);
}

async function downloadPixabay(niche, queries, dir, existing) {
  let count = existing.size;
  for (const q of queries) {
    if (count >= TARGET_PER_NICHE) return count;
    let page = 1;
    while (count < TARGET_PER_NICHE && page <= 30) {
      const url =
        `https://pixabay.com/api/?key=${PIXABAY_KEY}` +
        `&q=${encodeURIComponent(q)}` +
        `&image_type=photo&min_width=${MIN_WIDTH}` +
        `&orientation=horizontal` +
        `&per_page=200&page=${page}&safesearch=true`;
      let data;
      try {
        data = await fetchJSON(url);
      } catch (e) {
        console.log(`\n  ! pixabay error on "${q}" page ${page}: ${e.message}`);
        break;
      }
      if (!data.hits || data.hits.length === 0) break;
      for (const hit of data.hits) {
        if (count >= TARGET_PER_NICHE) break;
        const imgUrl = hit.largeImageURL || hit.webformatURL;
        if (!imgUrl) continue;
        const filename = `pixabay_${hit.id}.jpg`;
        if (existing.has(filename)) continue;
        const dest = path.join(dir, filename);
        try {
          await downloadFile(imgUrl, dest);
          existing.add(filename);
          count++;
          progress(niche, count, TARGET_PER_NICHE, 'pixabay');
        } catch (e) {
          // skip and continue
        }
      }
      if (data.hits.length < 200) break;
      page++;
      await sleep(200);
    }
  }
  return count;
}

async function downloadPexels(niche, queries, dir, existing, startCount) {
  let count = startCount;
  for (const q of queries) {
    if (count >= TARGET_PER_NICHE) return count;
    let page = 1;
    while (count < TARGET_PER_NICHE && page <= 50) {
      const url =
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}` +
        `&per_page=80&page=${page}&orientation=landscape`;
      let data;
      try {
        data = await fetchJSON(url, { Authorization: PEXELS_KEY });
      } catch (e) {
        console.log(`\n  ! pexels error on "${q}" page ${page}: ${e.message}`);
        break;
      }
      if (!data.photos || data.photos.length === 0) break;
      for (const photo of data.photos) {
        if (count >= TARGET_PER_NICHE) break;
        if (photo.width && photo.width < MIN_WIDTH) continue;
        const imgUrl =
          (photo.src && (photo.src.large2x || photo.src.original || photo.src.large)) || null;
        if (!imgUrl) continue;
        const filename = `pexels_${photo.id}.jpg`;
        if (existing.has(filename)) continue;
        const dest = path.join(dir, filename);
        try {
          await downloadFile(imgUrl, dest);
          existing.add(filename);
          count++;
          progress(niche, count, TARGET_PER_NICHE, 'pexels');
        } catch (e) {
          // skip and continue
        }
      }
      if (data.photos.length < 80) break;
      page++;
      await sleep(200);
    }
  }
  return count;
}

async function processNiche(niche, queries) {
  const dir = path.join(BASE_DIR, niche);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const existing = new Set(
    fs.readdirSync(dir).filter((f) => !f.endsWith('.part'))
  );
  console.log(`\n=== [${niche}] start (existing: ${existing.size}) ===`);
  if (existing.size >= TARGET_PER_NICHE) {
    console.log(`  already complete (${existing.size})`);
    return;
  }
  let count = await downloadPixabay(niche, queries, dir, existing);
  console.log(`\n  pixabay finished at ${count}/${TARGET_PER_NICHE}`);
  if (count < TARGET_PER_NICHE) {
    console.log(`  switching to pexels...`);
    count = await downloadPexels(niche, queries, dir, existing, count);
    console.log(`\n  pexels finished at ${count}/${TARGET_PER_NICHE}`);
  }
  console.log(`=== [${niche}] done: ${count} photos ===`);
}

async function main(nicheFilter) {
  try {
    if (!fs.existsSync(BASE_DIR)) fs.mkdirSync(BASE_DIR, { recursive: true });
  } catch (e) {
    console.error(`Cannot create base directory ${BASE_DIR}: ${e.message}`);
    console.error(`Check that the drive exists and is writable.`);
    process.exit(2);
  }
  console.log(`photo-downloader started`);
  console.log(`target: ${TARGET_PER_NICHE} per niche, min width ${MIN_WIDTH}px`);
  console.log(`saving to: ${BASE_DIR}`);
  console.log(`niches: ${nicheFilter ? nicheFilter : Object.keys(NICHES).length}`);
  const summary = {};
  for (const [niche, queries] of Object.entries(NICHES)) {
    if (nicheFilter && niche !== nicheFilter) continue;
    try {
      await processNiche(niche, queries);
      const dir = path.join(BASE_DIR, niche);
      summary[niche] = fs.readdirSync(dir).filter((f) => !f.endsWith('.part')).length;
    } catch (e) {
      console.log(`\n!! niche "${niche}" failed: ${e.message}`);
      summary[niche] = 'ERROR';
    }
  }
  console.log('\n========== SUMMARY ==========');
  for (const [n, c] of Object.entries(summary)) {
    console.log(`  ${n.padEnd(12)} ${c}`);
  }
  console.log('=============================');
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const getFlag = (name) => {
    const m = argv.find((a) => a.startsWith(`--${name}=`));
    return m ? m.slice(name.length + 3) : null;
  };
  const limitArg = getFlag('limit');
  if (limitArg) {
    const n = parseInt(limitArg, 10);
    if (!Number.isFinite(n) || n <= 0) {
      console.error('--limit must be a positive integer');
      process.exit(2);
    }
    TARGET_PER_NICHE = n;
  }
  const nicheArg = getFlag('niche');
  if (nicheArg && !NICHES[nicheArg]) {
    console.error(`unknown niche: ${nicheArg}`);
    console.error(`available: ${Object.keys(NICHES).join(', ')}`);
    process.exit(2);
  }

  if (process.argv.includes('--dry-run')) {
    console.log('dry-run OK');
    console.log('niches:', Object.keys(NICHES).length);
    console.log('target per niche:', TARGET_PER_NICHE);
    console.log('min width:', MIN_WIDTH);
    console.log('base dir:', BASE_DIR);
    process.exit(0);
  }
  main(nicheArg).catch((err) => {
    console.error('\nFATAL:', err);
    process.exit(1);
  });
}

module.exports = { NICHES, TARGET_PER_NICHE, MIN_WIDTH, BASE_DIR };
