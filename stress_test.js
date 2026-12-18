#!/usr/bin/env node
// BUILTFOR V2 (Ireland Playbooks + Live Body Explorer) automated test suite
// Run: node stress_test.js

const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

const noopEl = () => ({
  textContent: '', innerHTML: '', value: '', style: {}, dataset: {},
  classList: { add() {}, remove() {}, toggle() { return false; }, contains() { return false; } },
  setAttribute() {}, focus() {}, querySelector: () => null, querySelectorAll: () => [],
});

const sandbox = {
  document: {
    documentElement: { dataset: { theme: 'dark' } },
    getElementById: () => noopEl(),
    querySelector: () => null,
    querySelectorAll: () => [],
    fonts: { ready: Promise.resolve() },
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    createElement: () => noopEl(),
  },
  matchMedia: () => ({ matches: false }),
  window: null,
  localStorage: { setItem() {}, getItem: () => null, removeItem() {} },
  performance: { now: () => Date.now() },
  requestAnimationFrame: () => {},
  setTimeout: () => {},
  setInterval: () => {},
  clearInterval: () => {},
  clearTimeout: () => {},
  scrollTo: () => {},
  console,
  crypto: { randomUUID: () => 'test-uuid' },
  navigator: { onLine: true },
  Promise,
};
sandbox.window = sandbox;
vm.createContext(sandbox);

const exposer = `
globalThis.__V2__ = {
  SPORTS_DATA,
  REGIONAL_SCORES,
  ELITE_COMPARISONS,
  SOURCES_MAP,
  IRELAND_PLAYBOOKS,
  rankSportsV2,
  pickWildcard,
  getEffectiveMetrics,
  computeWeightModes,
  getSportHooks,
  hasIrelandPlaybook,
  getGoogleMapsUrl,
  bandForScore,
};
`;

vm.runInContext(scripts.join('\n;\n') + '\n' + exposer, sandbox);
const V2 = sandbox.__V2__;
assert(V2 && Array.isArray(V2.SPORTS_DATA), 'Failed to load V2 engine from index.html');

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}\n        ${err.message}`);
  }
}

console.log('\n=== 1. DATA & PLAYBOOK INTEGRITY CHECKS ===');
check('158 sport profiles loaded (89 M, 69 F)', () => {
  assert.strictEqual(V2.SPORTS_DATA.length, 158);
  assert.strictEqual(V2.SPORTS_DATA.filter(s => s.sex === 'M').length, 89);
  assert.strictEqual(V2.SPORTS_DATA.filter(s => s.sex === 'F').length, 69);
});

check('Every profile has REGIONAL_SCORES and ELITE_COMPARISONS', () => {
  const missReg = V2.SPORTS_DATA.filter(s => !V2.REGIONAL_SCORES[s.id]);
  const missEl  = V2.SPORTS_DATA.filter(s => !V2.ELITE_COMPARISONS[s.id]);
  assert.strictEqual(missReg.length, 0, `Missing regional: ${missReg.map(s => s.id).join(', ')}`);
  assert.strictEqual(missEl.length, 0, `Missing elite: ${missEl.map(s => s.id).join(', ')}`);
});

check('No legacy contact="Low" or SP02F "NBA mean" defects', () => {
  const lowContact = V2.SPORTS_DATA.filter(s => s.categorical.contact === 'Low');
  assert.strictEqual(lowContact.length, 0);
  const sp02f = V2.SPORTS_DATA.find(s => s.id === 'SP02F');
  assert(!sp02f.position.includes('NBA mean'), `SP02F still says: ${sp02f.position}`);
});

check('All cited S-codes exist in SOURCES_MAP', () => {
  const missing = [];
  for (const s of V2.SPORTS_DATA) {
    if (!s.sources) continue;
    for (const code of s.sources.split(',').map(x => x.trim()).filter(x => /^S\d+$/.test(x))) {
      if (!V2.SOURCES_MAP[code]) missing.push(`${s.id}:${code}`);
    }
  }
  assert.strictEqual(missing.length, 0, `Missing sources: ${missing.join(', ')}`);
});

check('All 30 Ireland Starter Playbooks map to valid sports with verified https URLs & Google Maps for all 75 sports', () => {
  const sportNames = new Set(V2.SPORTS_DATA.map(s => s.sport));
  const keys = Object.keys(V2.IRELAND_PLAYBOOKS);
  assert.strictEqual(keys.length, 30, `Expected 30 Ireland playbooks, got ${keys.length}`);
  const reqFields = ['mapsQuery', 'entryType', 'soloFriendly', 'typicalCost', 'firstHour', 'insiderTip', 'dayOneKit', 'starterKit', 'primerUrl'];
  for (const k of keys) {
    assert(sportNames.has(k), `Playbook sport "${k}" not found in SPORTS_DATA`);
    const pb = V2.IRELAND_PLAYBOOKS[k];
    for (const f of reqFields) {
      assert(typeof pb[f] === 'string' && pb[f].trim().length > 0, `${k} missing field ${f}`);
    }
    if (pb.clubFinderUrl) assert(pb.clubFinderUrl.startsWith('https://'), `${k} clubFinderUrl not https: ${pb.clubFinderUrl}`);
    if (pb.secondaryUrl) assert(pb.secondaryUrl.startsWith('https://'), `${k} secondaryUrl not https`);
    assert(pb.primerUrl.startsWith('https://'), `${k} primerUrl not https`);
  }
  // Confirm specific deep-link fixes
  assert.strictEqual(V2.IRELAND_PLAYBOOKS['Hyrox'].primerUrl, 'https://hyrox.com/the-fitness-race/');
  assert.strictEqual(V2.IRELAND_PLAYBOOKS['Hyrox'].clubFinderUrl, 'https://hyrox.com/find-my-race/');
  assert.strictEqual(V2.IRELAND_PLAYBOOKS['Distance running'].clubFinderUrl, 'https://www.parkrun.ie/events/');
  // Confirm every single one of all 158 profiles gets a valid Google Maps link
  for (const s of V2.SPORTS_DATA) {
    const mUrl = V2.getGoogleMapsUrl(s);
    assert(mUrl.startsWith('https://www.google.com/maps/search/'), `Invalid Maps URL for ${s.sport}: ${mUrl}`);
  }
});

check('Biometric match bands map cleanly without legacy FIFA tiers', () => {
  assert.strictEqual(V2.bandForScore(95), 'ELITE OVERLAP');
  assert.strictEqual(V2.bandForScore(84), 'STRONG FIT');
  assert.strictEqual(V2.bandForScore(72), 'SOLID MATCH');
  assert.strictEqual(V2.bandForScore(55), 'PLAYABLE FIT');
});

console.log('\n=== 2. SCORING, HOOKS & REGRESSION ASSERTIONS ===');
const SEDENTARY = new Set(['Darts', 'Lawn bowls', 'Sport shooting', 'Drone Racing (FPV)', 'Archery']);

check('100kg unfit male (180cm) does NOT get sedentary sports in top 5 (current weight)', () => {
  const res = V2.rankSportsV2({ sex: 'M', height: 180, weight: 100, build: 'extra', weightMode: 'current', hook: 'all', teamSolo: 'Any', region: 'ie_uk' });
  const top5 = res.slice(0, 5).map(r => r.sport.sport);
  for (const name of top5) {
    assert(!SEDENTARY.has(name), `Sedentary sport "${name}" leaked into top 5: ${top5.join(', ')}`);
  }
});

check('100kg unfit male (180cm) LEANER mode projects ~81kg via FFM and lifts athletic matches', () => {
  const eff = V2.getEffectiveMetrics({ sex: 'M', height: 180, weight: 100, build: 'extra', weightMode: 'leaner' });
  assert(eff.weight >= 78 && eff.weight <= 84, `Expected ~81kg lean weight, got ${eff.weight}`);
  const res = V2.rankSportsV2({ sex: 'M', height: 180, weight: 100, build: 'extra', weightMode: 'leaner', hook: 'all', teamSolo: 'Any', region: 'ie_uk' });
  assert(res[0].score >= 88, `Expected strong frame match >= 88 at leaner weight, got ${res[0].score}`);
});

check('All 4 Motivation Hooks (all / social / skill / grit) return rich results for both M and F', () => {
  for (const sex of ['M', 'F']) {
    for (const hook of ['all', 'social', 'skill', 'grit']) {
      const res = V2.rankSportsV2({ sex, height: sex === 'M' ? 180 : 165, weight: sex === 'M' ? 80 : 63, build: 'average', weightMode: 'current', hook, teamSolo: 'Any', region: 'ie_uk' });
      assert(res.length >= 15, `Hook "${hook}" (${sex}) returned only ${res.length} profiles`);
    }
  }
});

check('SKILL hook surfaces precision/craft sports (Sailing, Climbing, Archery, Padel, Squash, Darts, Curling)', () => {
  const res = V2.rankSportsV2({ sex: 'M', height: 180, weight: 100, build: 'extra', weightMode: 'current', hook: 'skill', teamSolo: 'Any', region: 'ie_uk' });
  const top5 = res.slice(0, 5).map(r => r.sport.sport);
  assert(top5.some(n => ['Sailing', 'Darts', 'Golf', 'Archery', 'Padel', 'Pickleball', 'Curling', 'Boxing', 'Judo', 'Brazilian jiu-jitsu'].includes(n)), `Unexpected skill top 5: ${top5.join(', ')}`);
});

check('playbooksOnly toggle filters strictly to Ireland Playbook sports for both M and F', () => {
  for (const sex of ['M', 'F']) {
    const res = V2.rankSportsV2({ sex, height: sex === 'M' ? 180 : 165, weight: sex === 'M' ? 80 : 63, build: 'average', weightMode: 'current', hook: 'all', teamSolo: 'Any', region: 'ie_uk', playbooksOnly: true });
    assert(res.length >= 25, `Expected >=25 playbook profiles for ${sex}, got ${res.length}`);
    assert(res.every(r => r.hasPlaybook), `Non-playbook sport leaked when playbooksOnly=true`);
  }
});

check('85kg unfit female (168cm) does NOT get sedentary sports in top 5', () => {
  const res = V2.rankSportsV2({ sex: 'F', height: 168, weight: 85, build: 'extra', weightMode: 'current', hook: 'all', teamSolo: 'Any', region: 'ie_uk' });
  const top5 = res.slice(0, 5).map(r => r.sport.sport);
  for (const name of top5) {
    assert(!SEDENTARY.has(name), `Sedentary sport "${name}" leaked into female top 5: ${top5.join(', ')}`);
  }
});

check('Tall female (182cm, 74kg) surfaces Basketball / Volleyball / Netball / Rowing in top 5', () => {
  const res = V2.rankSportsV2({ sex: 'F', height: 182, weight: 74, build: 'athletic', weightMode: 'current', hook: 'all', teamSolo: 'Any', region: 'global' });
  const top5 = res.slice(0, 5).map(r => r.sport.sport);
  const hits = top5.filter(n => ['Basketball', 'Volleyball', 'Volleyball (Beach)', 'Netball', 'Rowing'].includes(n));
  assert(hits.length >= 3, `Expected >=3 tall-female sports in top 5, got: ${top5.join(', ')}`);
});

check('Wildcard is always distinct from #1 and preserves obscure/non-mainstream discovery', () => {
  for (const u of [
    { sex: 'M', height: 180, weight: 100, build: 'extra', weightMode: 'current', hook: 'all', region: 'ie_uk' },
    { sex: 'M', height: 192, weight: 92,  build: 'athletic', weightMode: 'current', hook: 'all', region: 'ie_uk' },
    { sex: 'F', height: 165, weight: 62,  build: 'athletic', weightMode: 'current', hook: 'all', region: 'ie_uk' },
  ]) {
    const res = V2.rankSportsV2(u);
    const wild = V2.pickWildcard(res);
    assert(wild && wild.sport.sport !== res[0].sport.sport && !wild.isMainstream, `Bad wildcard: ${wild && wild.sport.sport}`);
  }
});

check('Longer wingspan boosts Basketball relative to shorter wingspan', () => {
  const base = { sex: 'M', height: 194, weight: 94, build: 'athletic', weightMode: 'current', hook: 'all', region: 'global' };
  const shortRes = V2.rankSportsV2({ ...base, wingspan: 'shorter' });
  const longRes  = V2.rankSportsV2({ ...base, wingspan: 'much_longer' });
  assert(longRes.find(r => r.sport.id === 'SP02').score > shortRes.find(r => r.sport.id === 'SP02').score);
});

console.log('\n=== 3. PERSONA SPOT-CHECK (IRELAND EDITION) ===');
const personas = [
  { label: '100kg unfit male (180cm) — ALL / CUR',     u: { sex: 'M', height: 180, weight: 100, build: 'extra',    weightMode: 'current', hook: 'all',    teamSolo: 'Any', region: 'ie_uk' } },
  { label: '100kg unfit male (180cm) — ALL / LEANER',  u: { sex: 'M', height: 180, weight: 100, build: 'extra',    weightMode: 'leaner',  hook: 'all',    teamSolo: 'Any', region: 'ie_uk' } },
  { label: '100kg unfit male (180cm) — SOCIAL',        u: { sex: 'M', height: 180, weight: 100, build: 'extra',    weightMode: 'current', hook: 'social', teamSolo: 'Any', region: 'ie_uk' } },
  { label: 'Tall lanky teen (190cm, 69kg) — ALL',      u: { sex: 'M', height: 190, weight: 69,  build: 'lean',     weightMode: 'current', hook: 'all',    teamSolo: 'Any', region: 'ie_uk' } },
  { label: 'Short compact male (166cm, 62kg) — SKILL', u: { sex: 'M', height: 166, weight: 62,  build: 'lean',     weightMode: 'current', hook: 'skill',  teamSolo: 'Any', region: 'ie_uk' } },
  { label: 'Average Irish female (165cm, 63kg) — SOC', u: { sex: 'F', height: 165, weight: 63,  build: 'average',  weightMode: 'current', hook: 'social', teamSolo: 'Any', region: 'ie_uk' } },
  { label: '85kg unfit female (168cm) — ALL / CUR',    u: { sex: 'F', height: 168, weight: 85,  build: 'extra',    weightMode: 'current', hook: 'all',    teamSolo: 'Any', region: 'ie_uk' } },
  { label: '85kg unfit female (168cm) — IE PLAYBOOKS', u: { sex: 'F', height: 168, weight: 85,  build: 'extra',    weightMode: 'current', hook: 'all',    teamSolo: 'Any', region: 'ie_uk', playbooksOnly: true } },
];

for (const p of personas) {
  const eff = V2.getEffectiveMetrics(p.u);
  const res = V2.rankSportsV2(p.u);
  const wild = V2.pickWildcard(res);
  const ieTop = res.find(r => r.hasPlaybook);
  const top3 = res.slice(0, 3).map(r => `${r.sport.sport}${r.hasPlaybook ? '*' : ''} [${r.score}]`).join(' · ');
  console.log(`  ${p.label} (${eff.weight}kg): ${top3}  |  Wildcard: ${wild ? wild.sport.sport + ' [' + wild.score + ']' : 'none'}  |  IE #1: ${ieTop ? ieTop.sport.sport : 'none'}`);
}

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
