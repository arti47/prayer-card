// Persona simulation — serve the repo on :8899, then node tools/persona_sim.js
// Six kinds of user live with the app for 7–30 simulated days (clock moved each day):
// very lazy, busy/interrupted, first-timer, older (320px, Large, dark), keen journaler,
// intercessor. Reports taps per session, scrolls, small/covered/unnamed controls, errors,
// and whether Scripture reached them, the reading plan moved on and cards were prayed.
// Persona simulation: six kinds of user, each living with the app for a run of days.
const { chromium } = require('playwright');
const URL = 'http://localhost:8899/index.html';
const OUT = './';
const DAY0 = new Date(2026, 11, 1);           // Tue 1 Dec 2026

function mkTracker(name){ return { name, taps:0, scrolls:new Set(), small:new Set(), covered:new Set(), unnamed:new Set(), errors:new Set(), sessions:[], notes:[] }; }

async function setup(browser, opts){
  const ctx = await browser.newContext({ viewport: opts.vp || { width:390, height:844 }, hasTouch:true, isMobile:true, colorScheme: opts.dark ? 'dark' : 'light' });
  await ctx.addInitScript(() => {
    const s = localStorage.getItem('sim_now');
    if(s){ const D = Date, off = (+s) - D.now(); class FD extends D { constructor(...a){ super(...(a.length ? a : [D.now() + off])); } static now(){ return D.now() + off; } } window.Date = FD; }
  });
  const page = await ctx.newPage();
  return { ctx, page };
}
async function openAt(page, T, day, h, m = 0){
  const d = new Date(DAY0); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0);
  await page.evaluate(t => localStorage.setItem('sim_now', String(t)), d.getTime()).catch(() => {});
  await page.goto(URL); await page.waitForTimeout(700);
  return d;
}
async function tap(page, T, loc, why){
  loc = loc.first();
  await loc.waitFor({ state:'visible', timeout:4000 });
  const i = await loc.evaluate(el => {
    const r = el.getBoundingClientRect(), VH = innerHeight;
    const inView = r.top >= 0 && r.bottom <= VH && r.left >= 0 && r.right <= innerWidth;
    let covered = false;
    if(inView){ const t = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2); covered = !(t && (t === el || el.contains(t) || t.contains(el))); }
    return { w:Math.round(r.width), h:Math.round(r.height), inView, covered, name:(el.getAttribute('aria-label') || el.innerText || el.title || '').trim().slice(0,30) };
  });
  T.taps++;
  if(!i.inView) T.scrolls.add(why);
  if(i.covered) T.covered.add(why);
  if(i.w < 44 || i.h < 44) T.small.add(`${why} (${i.w}×${i.h})`);
  if(!i.name) T.unnamed.add(why);
  await loc.click(); await page.waitForTimeout(260);
}
async function prayThrough(page, T, { write = false } = {}){
  let taps = 0, guard = 0;
  await page.waitForFunction(() => dpMode === 'session', null, { timeout:4000 }).catch(() => {});
  while(guard++ < 45 && await page.evaluate(() => dpMode === 'session')){
    if(write){
      const tas = page.locator('#dp-content textarea:visible');
      const n = await tas.count();
      for(let k = 0; k < n; k++){ const ta = tas.nth(k); const id = await ta.getAttribute('id'); if(id === 'dp-passage') continue; if(!(await ta.inputValue()).trim()) await ta.fill('Lord, thank you.'); }
    }
    await tap(page, T, page.locator('.pl-nav-next'), 'Next/Prayed'); taps++;
  }
  return taps;
}
async function sessionFacts(page){
  return page.evaluate(() => { const s = loadDailySessions()[0]; if(!s) return null;
    const passage = s.steps?.meditation?.passage || s.steps?.psalm?.reference || '';
    return { plan:s.plan, passage: passage.split(' — ')[0].slice(0, 30), hasText: / — /.test(passage), wrote: JSON.stringify(s.steps).replace(/"(passage|reference)":"[^"]*"/g,'').match(/Lord, thank you/g)?.length || 0 }; });
}

const personas = {
  async lazy(b){ const T = mkTracker('Very lazy'); const { ctx, page } = await setup(b, {}); page.on('pageerror', e => T.errors.add(e.message));
    await page.goto(URL); await page.evaluate(() => { localStorage.setItem('tutorial_seen','1'); localStorage.setItem('swipe_hint_seen','1'); });
    for(let d = 0; d < 30; d++){
      if(d % 3 === 2) continue;                        // skips every third day
      await openAt(page, T, d, 7, 40); const t0 = T.taps;
      await tap(page, T, page.locator('.pray-now'), 'Pray now');
      await prayThrough(page, T);
      T.sessions.push({ day:d, taps:T.taps - t0, ...(await sessionFacts(page)) });
    }
    await ctx.close(); return T; },

  async busy(b){ const T = mkTracker('Busy, interrupted'); const { ctx, page } = await setup(b, {}); page.on('pageerror', e => T.errors.add(e.message));
    await page.goto(URL); await page.evaluate(() => { localStorage.setItem('tutorial_seen','1'); localStorage.setItem('swipe_hint_seen','1'); });
    for(let d = 0; d < 14; d++){
      await openAt(page, T, d, 12, 30); const t0 = T.taps;
      await tap(page, T, page.locator('.pray-now'), 'Pray now');
      for(let k = 0; k < 3; k++) await tap(page, T, page.locator('.pl-nav-next'), 'Next/Prayed');
      await tap(page, T, page.locator('#session-bar button').first(), 'Close (interrupted)');
      await openAt(page, T, d, 15, 10);
      const label = await page.locator('.pray-now').innerText();
      if(!/Continue/.test(label)) T.notes.push(`day ${d}: draft not offered after interruption (${label})`);
      await tap(page, T, page.locator('.pray-now'), 'Pray now · Continue');
      await prayThrough(page, T);
      T.sessions.push({ day:d, taps:T.taps - t0, ...(await sessionFacts(page)) });
    }
    await ctx.close(); return T; },

  async firstTimer(b){ const T = mkTracker('First-timer'); const { ctx, page } = await setup(b, {}); page.on('pageerror', e => T.errors.add(e.message));
    await page.goto(URL);
    await openAt(page, T, 0, 19, 0);
    const tour = await page.evaluate(() => document.getElementById('modal-tutorial')?.classList.contains('open'));
    if(!tour) T.notes.push('tour did not open on first launch');
    else { for(let k = 0; k < 4; k++) await tap(page, T, page.locator('.tut-btn-next'), 'Tour Next'); await tap(page, T, page.getByRole('button', { name:'Begin from scratch' }), 'Begin from scratch'); }
    const steps = await page.locator('.g-step-btn').count(); if(!steps) T.notes.push('Start here not shown');
    await tap(page, T, page.locator('.g-step-btn').first(), 'Start here 1: name someone');
    await page.locator('#f-person').fill('Mum'); await tap(page, T, page.locator('button', { hasText:'Save Card' }), 'Save Card');
    await page.evaluate(() => showView('guide')); await page.waitForTimeout(300);
    const t0 = T.taps; await tap(page, T, page.locator('.g-step-btn', { hasText:'Begin' }).first(), 'Start here 2: pray 15 minutes');
    await prayThrough(page, T); T.sessions.push({ day:0, taps:T.taps - t0, ...(await sessionFacts(page)) });
    for(let d = 1; d < 7; d++){ await openAt(page, T, d, 7, 15); const t1 = T.taps; await tap(page, T, page.locator('.pray-now'), 'Pray now'); await prayThrough(page, T); T.sessions.push({ day:d, taps:T.taps - t1, ...(await sessionFacts(page)) }); }
    await ctx.close(); return T; },

  async older(b){ const T = mkTracker('Older, small phone, Large text, dark'); const { ctx, page } = await setup(b, { vp:{ width:320, height:568 }, dark:true }); page.on('pageerror', e => T.errors.add(e.message));
    await page.goto(URL); await page.evaluate(() => { localStorage.setItem('tutorial_seen','1'); localStorage.setItem('swipe_hint_seen','1'); localStorage.setItem('text_size','large'); localStorage.setItem('theme','dark'); });
    for(let d = 0; d < 14; d++){
      await openAt(page, T, d, 21, 0); const t0 = T.taps;
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth); if(wide) T.notes.push(`day ${d}: page wider than screen`);
      await tap(page, T, page.locator('.pray-now'), 'Pray now');
      await prayThrough(page, T);
      T.sessions.push({ day:d, taps:T.taps - t0, ...(await sessionFacts(page)) });
    }
    await ctx.close(); return T; },

  async journaler(b){ const T = mkTracker('Keen journaler'); const { ctx, page } = await setup(b, {}); page.on('pageerror', e => T.errors.add(e.message));
    await page.goto(URL); await page.evaluate(() => { localStorage.setItem('tutorial_seen','1'); localStorage.setItem('swipe_hint_seen','1'); localStorage.setItem('write_mode','on'); });
    for(let d = 0; d < 14; d++){
      const date = await openAt(page, T, d, 6, 30); const t0 = T.taps;
      if(date.getDay() === 0){              // Sunday: Weekly Deep Time, writing every box
        await tap(page, T, page.locator('#nav-pl'), 'Weekly tab'); await tap(page, T, page.locator('button', { hasText:'Begin Full Session' }), 'Begin Full Session');
        let g = 0; while(g++ < 30 && await page.evaluate(() => plMode === 'session')){ const tas = page.locator('#pl-content textarea:visible'); for(let k = 0; k < await tas.count(); k++) await tas.nth(k).fill('Lord, thank you.'); await tap(page, T, page.locator('.pl-nav-next'), 'Next'); }
        T.sessions.push({ day:d, taps:T.taps - t0, plan:'weekly' }); continue;
      }
      await tap(page, T, page.locator('.pray-now'), 'Pray now');
      if(d === 0){ await page.evaluate(() => { while(!(dpCurrentStep().key === 'meditation' && dpSubIdx === 0)) dpNext(); }); await page.waitForTimeout(250);
        await tap(page, T, page.locator('#reading-track .rp-link', { hasText:'Change book' }), 'Change book'); await tap(page, T, page.locator('.rp-chip', { hasText:'John' }), 'John'); }
      await prayThrough(page, T, { write:true });
      T.sessions.push({ day:d, taps:T.taps - t0, ...(await sessionFacts(page)) });
    }
    await ctx.close(); return T; },

  async intercessor(b){ const T = mkTracker('Intercessor (story cards)'); const { ctx, page } = await setup(b, {}); page.on('pageerror', e => T.errors.add(e.message));
    await page.goto(URL); await page.evaluate(() => { localStorage.setItem('tutorial_seen','1'); localStorage.setItem('swipe_hint_seen','1'); });
    await openAt(page, T, 0, 8, 0); const t0 = T.taps;
    for(const n of ['Mum','Dad','Sam','Priya','Church plant']){ await tap(page, T, page.locator('#nav-cards'), 'Story Cards tab'); await tap(page, T, page.locator('#fab-btn'), '＋'); await page.locator('#f-person').fill(n); await tap(page, T, page.locator('button', { hasText:'Save Card' }), 'Save Card'); }
    T.notes.push(`adding 5 cards: ${T.taps - t0} taps`);
    for(let d = 0; d < 14; d++){
      await openAt(page, T, d, 8, 0); const t1 = T.taps;
      await tap(page, T, page.locator('#nav-cards'), 'Story Cards tab');
      await tap(page, T, page.locator('#view-cards button', { hasText:'Pray these now' }), 'Pray these now');
      let g = 0; while(g++ < 10){ if(await page.locator('.wn-finish').count()){ await tap(page, T, page.locator('.wn-finish'), 'Finish ✓'); break; } await tap(page, T, page.locator('.wn-btn[aria-label="Next card"]'), 'Next card ›'); }
      const prayed = await page.evaluate(() => loadCards().filter(c => c.lastPrayed === today()).length);
      T.sessions.push({ day:d, taps:T.taps - t1, plan:'cards', cardsPrayed:prayed });
    }
    await ctx.close(); return T; },
};

(async () => {
  const b = await chromium.launch(); const all = [];
  for(const [k, fn] of Object.entries(personas)){
    try { all.push(await fn(b)); } catch(e){ all.push({ name:k, crash:e.message.split('\n')[0] }); }
  }
  await b.close();
  require('fs').writeFileSync(OUT + 'results.json', JSON.stringify(all, (k, v) => v instanceof Set ? [...v] : v, 1));
  for(const T of all){
    if(T.crash){ console.log(`\n## ${T.name}: CRASH ${T.crash}`); continue; }
    const tp = T.sessions.map(s => s.taps);
    console.log(`\n## ${T.name}: ${T.sessions.length} sessions, taps/session avg ${(tp.reduce((a,b)=>a+b,0)/tp.length).toFixed(1)} (min ${Math.min(...tp)}, max ${Math.max(...tp)})`);
    console.log('  scrolled to:', [...T.scrolls].join(', ') || '—');
    console.log('  small:', [...T.small].join(', ') || '—', '| covered:', [...T.covered].join(', ') || '—', '| unnamed:', [...T.unnamed].join(', ') || '—');
    console.log('  errors:', [...T.errors].join(' | ') || '—');
    if(T.notes.length) console.log('  notes:', T.notes.join(' | '));
    console.log('  sessions:', T.sessions.slice(0, 8).map(s => `d${s.day}:${s.plan}${s.passage !== undefined ? '[' + (s.passage || 'NO SCRIPTURE') + ']' : ''}${s.cardsPrayed !== undefined ? '[' + s.cardsPrayed + ' cards]' : ''}${s.wrote ? '[wrote ' + s.wrote + ']' : ''}`).join(' '));
  }
})();
