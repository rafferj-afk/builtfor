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
  URLSearchParams,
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
  EVIDENCE_LABELS,
  BF_METHOD_LABELS,
  rankSportsV2,
  pickWildcard,
  getTopDistinctSports,
  buildShareUrl,
  parseShareQuery,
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
check('172 sport profiles loaded (94 M, 78 F) across 77 sports & SP58 removed', () => {
  assert.strictEqual(V2.SPORTS_DATA.length, 172);
  assert.strictEqual(V2.SPORTS_DATA.filter(s => s.sex === 'M').length, 94);
  assert.strictEqual(V2.SPORTS_DATA.filter(s => s.sex === 'F').length, 78);
  assert.strictEqual(new Set(V2.SPORTS_DATA.map(s => s.sport)).size, 77);
  assert(!V2.SPORTS_DATA.some(s => s.id === 'SP58'), 'Duplicate SP58 still present in SPORTS_DATA');
  assert(!V2.REGIONAL_SCORES['SP58'], 'Duplicate SP58 still present in REGIONAL_SCORES');
  assert(!V2.ELITE_COMPARISONS['SP58'], 'Duplicate SP58 still present in ELITE_COMPARISONS');
});

check('Every profile has REGIONAL_SCORES, ELITE_COMPARISONS, sources, and v3 meta fields', () => {
  const missReg = V2.SPORTS_DATA.filter(s => !V2.REGIONAL_SCORES[s.id]);
  const missEl  = V2.SPORTS_DATA.filter(s => !V2.ELITE_COMPARISONS[s.id]);
  const missSrc = V2.SPORTS_DATA.filter(s => !s.sources || !s.sources.trim());
  const badMeta = V2.SPORTS_DATA.filter(s => !s.meta || typeof s.meta.weightClass !== 'boolean' || ![-1, 0, 1].includes(s.meta.wingspanDir) || !s.meta.evidenceTier || !s.meta.bfMethod);
  assert.strictEqual(missReg.length, 0, `Missing regional: ${missReg.map(s => s.id).join(', ')}`);
  assert.strictEqual(missEl.length, 0, `Missing elite: ${missEl.map(s => s.id).join(', ')}`);
  assert.strictEqual(missSrc.length, 0, `Missing sources: ${missSrc.map(s => s.id).join(', ')}`);
  assert.strictEqual(badMeta.length, 0, `Invalid meta: ${badMeta.map(s => s.id).join(', ')}`);
});

check('No legacy contact="Low" or SP02F "NBA mean" defects', () => {
  const lowContact = V2.SPORTS_DATA.filter(s => s.categorical.contact === 'Low');
  assert.strictEqual(lowContact.length, 0);
  const sp02f = V2.SPORTS_DATA.find(s => s.id === 'SP02F');
  assert(!sp02f.position.includes('NBA mean'), `SP02F still says: ${sp02f.position}`);
});

check('All cited S-codes exist in SOURCES_MAP (136 verified sources, valid URLs)', () => {
  assert.strictEqual(Object.keys(V2.SOURCES_MAP).length, 136);
  for (const [k, v] of Object.entries(V2.SOURCES_MAP)) {
    if (v.url) assert(/^https?:\/\//.test(v.url), `Invalid URL on ${k}: ${v.url}`);
  }
  const missing = [];
  for (const s of V2.SPORTS_DATA) {
    if (!s.sources) continue;
    for (const code of s.sources.split(',').map(x => x.trim()).filter(x => /^S\d+$/.test(x))) {
      if (!V2.SOURCES_MAP[code]) missing.push(`${s.id}:${code}`);
    }
  }
  assert.strictEqual(missing.length, 0, `Missing sources: ${missing.join(', ')}`);
});

check('All 36 Ireland Starter Playbooks map to valid sports with verified https URLs & Google Maps for all 77 sports', () => {
  const sportNames = new Set(V2.SPORTS_DATA.map(s => s.sport));
  const keys = Object.keys(V2.IRELAND_PLAYBOOKS);
  assert.strictEqual(keys.length, 36, `Expected 36 Ireland playbooks, got ${keys.length}`);
  for (const added of ['Rugby sevens', 'Equestrian', 'Horse racing', 'CrossFit', 'Field hockey', 'Volleyball']) {
    assert(V2.IRELAND_PLAYBOOKS[added], `Missing Phase 4 Ireland playbook: ${added}`);
  }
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
  // Confirm every single one of all 171 profiles gets a valid Google Maps link
  for (const s of V2.SPORTS_DATA) {
    const mUrl = V2.getGoogleMapsUrl(s);
    assert(mUrl.startsWith('https://www.google.com/maps/search/'), `Invalid Maps URL for ${s.sport}: ${mUrl}`);
  }
});

check('Phase 4: 5 upgraded female cohorts use primary peer-reviewed S-codes & valid evidence provenance labels', () => {
  for (const id of ['SP19F', 'SP21F', 'SP22F', 'SP55F', 'SP68F']) {
    const s = V2.SPORTS_DATA.find(x => x.id === id);
    assert(s, `Missing ${id}`);
    assert(!/derived from/i.test(s.sources || ''), `${id} still marked derived: ${s.sources}`);
    assert(/^S\d+/.test(s.sources || ''), `${id} missing S-code citation: ${s.sources}`);
    assert(s.meta.evidenceTier !== 'emerging', `${id} should be cohort/pooled, got ${s.meta.evidenceTier}`);
  }
  for (const s of V2.SPORTS_DATA) {
    assert(V2.EVIDENCE_LABELS[s.meta.evidenceTier], `Missing EVIDENCE_LABELS for ${s.id}: ${s.meta.evidenceTier}`);
    assert(V2.BF_METHOD_LABELS[s.meta.bfMethod], `Missing BF_METHOD_LABELS for ${s.id}: ${s.meta.bfMethod}`);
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

check('Directional wingspan: +1 boosts Basketball (long>short), -1 boosts Powerlifting (short>long)', () => {
  const bBase = { sex: 'M', height: 194, weight: 94, build: 'lean', weightMode: 'current', hook: 'all', region: 'global' };
  const bShort = V2.rankSportsV2({ ...bBase, wingspan: 'shorter' }).find(r => r.sport.id === 'SP02');
  const bLong  = V2.rankSportsV2({ ...bBase, wingspan: 'much_longer' }).find(r => r.sport.id === 'SP02');
  assert(bLong.score > bShort.score, `Expected Basketball long (${bLong.score}) > short (${bShort.score})`);

  const pBase = { sex: 'M', height: 174, weight: 90, build: 'lean', weightMode: 'current', hook: 'all', region: 'global' };
  const pShort = V2.rankSportsV2({ ...pBase, wingspan: 'shorter' }).find(r => r.sport.id === 'SP23');
  const pLong  = V2.rankSportsV2({ ...pBase, wingspan: 'much_longer' }).find(r => r.sport.id === 'SP23');
  assert(pShort.score > pLong.score, `Expected Powerlifting short (${pShort.score}) > long (${pLong.score})`);
});

check('Judo (weightClass=true) is exempt from sdSpreadPenalty and scores strongly for matched build', () => {
  const judoM = V2.SPORTS_DATA.find(s => s.id === 'SP15');
  const judoF = V2.SPORTS_DATA.find(s => s.id === 'SP15F');
  assert.strictEqual(judoM.meta.weightClass, true);
  assert.strictEqual(judoF.meta.weightClass, true);
  const resM = V2.rankSportsV2({ sex: 'M', height: 176, weight: 80, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const scoreM = resM.find(r => r.sport.id === 'SP15').score;
  assert(scoreM >= 90, `Expected Judo M >= 90 without sdSpreadPenalty, got ${scoreM}`);
  const resF = V2.rankSportsV2({ sex: 'F', height: 165, weight: 65, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const scoreF = resF.find(r => r.sport.id === 'SP15F').score;
  assert(scoreF >= 90, `Expected Judo F >= 90 without sdSpreadPenalty, got ${scoreF}`);
});

check('Women\'s Rugby Forwards (SP06F) vs Backs (SP06Fb) separate cleanly by morphology', () => {
  const fwdUser = V2.rankSportsV2({ sex: 'F', height: 172, weight: 85, build: 'average', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const fFwd = fwdUser.find(r => r.sport.id === 'SP06F').score;
  const fBck = fwdUser.find(r => r.sport.id === 'SP06Fb').score;
  assert(fFwd > fBck + 10, `Expected 85kg female to favour Forwards (${fFwd}) over Backs (${fBck})`);

  const bckUser = V2.rankSportsV2({ sex: 'F', height: 167, weight: 72, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const bFwd = bckUser.find(r => r.sport.id === 'SP06F').score;
  const bBck = bckUser.find(r => r.sport.id === 'SP06Fb').score;
  assert(bBck >= bFwd + 5, `Expected 72kg lean female to favour Backs (${bBck}) over Forwards (${bFwd})`);
  assert.strictEqual(bckUser[0].sport.id, 'SP06Fb', `Expected SP06Fb #1 for 167/72 lean F, got ${bckUser[0].sport.id}`);
});

check('FFMI cleanly separates lean 100kg male from extra-BF 100kg male at identical height/weight', () => {
  const leanRes  = V2.rankSportsV2({ sex: 'M', height: 180, weight: 100, build: 'lean',  weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const extraRes = V2.rankSportsV2({ sex: 'M', height: 180, weight: 100, build: 'extra', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  for (const [id, minGap] of [['SP06', 12], ['SP06b', 8], ['SP23', 10], ['SP63', 10]]) {
    const lScore = leanRes.find(r => r.sport.id === id).score;
    const eScore = extraRes.find(r => r.sport.id === id).score;
    assert(lScore - eScore >= minGap, `Expected >=${minGap}pt FFMI separation on ${id}, got lean=${lScore} vs extra=${eScore}`);
  }
});

check('HYROX mass decoupling: rewards leanness strongly while tolerating wider body mass', () => {
  const leanLight = V2.rankSportsV2({ sex: 'M', height: 177, weight: 70, build: 'lean',  weightMode: 'current', hook: 'all', region: 'ie_uk' }).find(r => r.sport.id === 'SP62').score;
  const leanHeavy = V2.rankSportsV2({ sex: 'M', height: 177, weight: 86, build: 'lean',  weightMode: 'current', hook: 'all', region: 'ie_uk' }).find(r => r.sport.id === 'SP62').score;
  const extraMean = V2.rankSportsV2({ sex: 'M', height: 177, weight: 77, build: 'extra', weightMode: 'current', hook: 'all', region: 'ie_uk' }).find(r => r.sport.id === 'SP62').score;
  assert(leanLight >= 82 && leanHeavy >= 82, `Expected both lean 70kg (${leanLight}) and lean 86kg (${leanHeavy}) >= 82 on HYROX`);
  assert(leanLight > extraMean + 10, `Expected lean 70kg (${leanLight}) >> extra-BF mean 77kg (${extraMean}) on HYROX`);
});

check('All 14 new Irish profiles exist and surface strongly for matching Irish builds', () => {
  const newIds = ['SP06Fb','SP77F','SP08b','SP08Fb','SP13c','SP32F','SP67F','SP01Fb','SP02Fb','SP03b','SP03Fb','SP76','SP76b','SP76F'];
  for (const id of newIds) {
    assert(V2.SPORTS_DATA.some(s => s.id === id), `Missing new profile ${id}`);
  }
  const lwRower = V2.rankSportsV2({ sex: 'M', height: 181, weight: 72, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert.strictEqual(lwRower[0].sport.id, 'SP08b', `Expected SP08b #1 for 181/72 lean M, got ${lwRower[0].sport.id}`);
  assert(lwRower.find(r => r.sport.id === 'SP13c').score >= 85, `SP13c score too low for 181/72 lean M`);

  const welterBoxer = V2.rankSportsV2({ sex: 'M', height: 177, weight: 73, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(welterBoxer.find(r => r.sport.id === 'SP13c').score >= 92, `SP13c score too low for 177/73 lean M`);

  const lgfaF = V2.rankSportsV2({ sex: 'F', height: 169, weight: 69, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert.strictEqual(lgfaF[0].sport.id, 'SP38', `Expected LGFA SP38 #1 for 169/69 lean F, got ${lgfaF[0].sport.id}`);

  const jockeyM = V2.rankSportsV2({ sex: 'M', height: 165, weight: 55, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(jockeyM.find(r => r.sport.id === 'SP76').score >= 88, `SP76 Flat Jockey score too low`);
  const nhJockey = V2.rankSportsV2({ sex: 'M', height: 174, weight: 65, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(nhJockey.find(r => r.sport.id === 'SP76b').score >= 88, `SP76b NH Jockey score too low`);
  const jockeyF = V2.rankSportsV2({ sex: 'F', height: 158, weight: 52, build: 'average', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(jockeyF.find(r => r.sport.id === 'SP76F').score >= 86, `SP76F Female Jockey score too low`);

  const fSevens = V2.rankSportsV2({ sex: 'F', height: 169, weight: 66, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(fSevens.find(r => r.sport.id === 'SP77F').score >= 90, `SP77F Rugby Sevens F score too low`);
  assert(fSevens.find(r => r.sport.id === 'SP32F').score >= 88, `SP32F Sailing ILCA 6 F score too low`);

  const fEquestAll   = V2.rankSportsV2({ sex: 'F', height: 164, weight: 63, build: 'average', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const fEquestSkill = V2.rankSportsV2({ sex: 'F', height: 164, weight: 63, build: 'average', weightMode: 'current', hook: 'skill', region: 'ie_uk' });
  assert(fEquestAll.find(r => r.sport.id === 'SP67F').score >= 75, `SP67F Equestrian F (all) score too low`);
  assert(fEquestSkill.find(r => r.sport.id === 'SP67F').score >= 90, `SP67F Equestrian F (skill) score too low`);

  const fGk = V2.rankSportsV2({ sex: 'F', height: 172, weight: 65, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(fGk.find(r => r.sport.id === 'SP01Fb').score >= 90, `SP01Fb Female GK score too low`);

  const mSevens = V2.rankSportsV2({ sex: 'M', height: 183, weight: 90, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  assert(mSevens.find(r => r.sport.id === 'SP77').score >= 90, `SP77 Male Rugby Sevens score too low`);
});

check('Phase 5: Shareable URL round-trip, Top-5 email sport deduplication, clean notes, and static SEO/trust pages exist', () => {
  const u = { sex: 'F', height: 169, weight: 68, build: 'lean', weightMode: 'leaner', wingspan: 'longer', hook: 'social' };
  const url = V2.buildShareUrl(u);
  const parsed = V2.parseShareQuery(url.slice(url.indexOf('?')));
  assert.deepStrictEqual({ ...parsed }, u);

  const ranked = V2.rankSportsV2({ sex: 'M', height: 182, weight: 82, build: 'lean', weightMode: 'current', hook: 'all', region: 'ie_uk' });
  const top5 = V2.getTopDistinctSports(ranked, 5);
  assert.strictEqual(top5.length, 5);
  assert.strictEqual(new Set(top5.map(r => r.sport.sport)).size, 5, 'Duplicate sport leaked into Top 5');

  const staleNotes = V2.SPORTS_DATA.filter(s => /placeholder|v0\.3|\bcullen\b/i.test(s.notes || ''));
  assert.strictEqual(staleNotes.length, 0, `Stale draft notes found: ${staleNotes.map(s => s.id).join(', ')}`);

  for (const rel of ['methodology.html', 'about.html', 'terms.html', 'privacy.html', 'robots.txt', 'sitemap.xml', 'sports/index.html', 'sports/rugby-sevens.html', 'sports/hurling.html']) {
    assert(fs.existsSync(__dirname + '/' + rel), `Missing Phase 5 static asset: ${rel}`);
  }
  const methHtml = fs.readFileSync(__dirname + '/methodology.html', 'utf8');
  assert(!methHtml.includes('Literature synthesis'), 'methodology.html still has un-cited fallback row');
  for (const rel of ['index.html', 'about.html', 'terms.html', 'privacy.html', 'methodology.html']) {
    const txt = fs.readFileSync(__dirname + '/' + rel, 'utf8');
    assert(!/Joe Rafferty/i.test(txt), `Personal name still present in ${rel}`);
    assert(!/contact@builtfor\.fit/i.test(txt), `Dead contact email still present in ${rel}`);
  }
  const sportPages = fs.readdirSync(__dirname + '/sports').filter(f => f.endsWith('.html') && f !== 'index.html');
  assert.strictEqual(sportPages.length, 77, `Expected 77 per-sport pages, got ${sportPages.length}`);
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
