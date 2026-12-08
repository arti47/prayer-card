// Ease-of-use task audit — serve the repo on :8899 (python3 -m http.server 8899), then node tools/ux_audit.js
// 20 everyday tasks with real taps at 390×844. A task passes when it completes within its
// tap budget, needs no scrolling (unless allowed), every control tapped is ≥44×44pt,
// uncovered and named, and no page error occurs.
// Task audit: 20 everyday tasks, done with real taps at 390x844.
const { chromium } = require('playwright');
const MIN = 44, VW = 390, VH = 844;
const URL = 'http://localhost:8899/index.html';
const results = [];
let page, errs = [], cur;

async function tap(loc, why){
  loc = loc.first();
  await loc.waitFor({ state:'visible', timeout:4000 });
  const info = await loc.evaluate((el, VH) => {
    const r = el.getBoundingClientRect();
    const inView = r.top >= 0 && r.bottom <= VH && r.left >= 0 && r.right <= innerWidth;
    let covered = false;
    if(inView){ const t = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2); covered = !(t && (t === el || el.contains(t) || t.contains(el)));
      if(covered && t && t.closest('.cf-save-bar, #session-foot')) return { w: Math.round(r.width), h: Math.round(r.height), inView: false, covered: false, name: (el.getAttribute('aria-label') || el.innerText || el.value || el.title || '').trim().slice(0,40) }; }
    const name = (el.getAttribute('aria-label') || el.innerText || el.value || el.title || '').trim();
    return { w: Math.round(r.width), h: Math.round(r.height), inView, covered, name: name.slice(0,40) };
  }, VH);
  cur.taps++;
  if(!info.inView) cur.scrolls.push(why);
  if(info.covered) cur.covered.push(why);
  if(info.w < MIN || info.h < MIN) cur.small.push(`${why} ${info.w}×${info.h}`);
  if(!info.name) cur.unnamed.push(why);
  await loc.click();
  await page.waitForTimeout(350);
}
async function type(loc, text){ await loc.first().fill(text); await page.waitForTimeout(150); }
async function open(){ await page.goto(URL); await page.waitForTimeout(900); }
const T = (n, budget, fn, scrollsOk = 0) => ({ n, budget, fn, scrollsOk });
const txt = s => page.getByText(s, { exact:false });
const btn = s => page.getByRole('button', { name: s });

const tasks = [
  T('Start this morning’s prayer', 1, async () => { await open(); await tap(page.locator('.pray-now'), 'Pray now'); return page.evaluate(() => dpMode === 'session'); }),
  T('Pray a screen without typing', 1, async () => { await tap(page.locator('.pl-nav-next'), 'Prayed →'); return page.evaluate(() => dpSubIdx > 0 || dpStepIdx > 0); }),
  T('Write a line while praying', 2, async () => { await page.evaluate(() => { while(!(dpCurrentStep().key==='prayer')) dpNext(); }); await page.waitForTimeout(300); await tap(page.locator('.pm-write:visible'), 'Write something'); await type(page.locator('.pm-wrap:not(.pm-closed) textarea'), 'Thank you'); return page.evaluate(() => !!document.querySelector('.pm-wrap:not(.pm-closed) textarea')?.value); }),
  T('Leave a prayer and come back to it', 2, async () => { await tap(page.locator('#session-bar button').first(), 'Close session'); await open(); await tap(page.locator('.pray-now'), 'Pray now · Continue'); return page.evaluate(() => dpMode === 'session'); }),
  T('Change the book you read through', 3, async () => {
    await page.evaluate(() => { dpStepIdx = dpCurrentPlan().steps.findIndex(x => x.key==='meditation'); dpSubIdx = 0; renderDailyPrayer(); });   // setup: go to the Passage screen
    await page.waitForTimeout(300);
    await tap(page.locator('#reading-track .rp-link', { hasText:'Change book' }), 'Change book'); await tap(page.locator('.rp-chip', { hasText:'Mark' }), 'Mark');
    return page.evaluate(() => /^Mark 1:1/.test(document.getElementById('dp-passage').value)); }, 1),
  T('Finish the prayer', 15, async () => { for(let i=0;i<15;i++){ if(await page.evaluate(() => dpMode !== 'session')) break; await tap(page.locator('.pl-nav-next'), 'Next/Prayed'); } return page.evaluate(() => dpMode === 'done'); }),
  T('Add someone to pray for', 4, async () => { await open(); await tap(page.locator('#nav-cards'), 'Story Cards tab'); await tap(page.locator('#fab-btn'), '＋'); await type(page.locator('#f-person'), 'Anna'); await tap(page.locator('button', { hasText:'Save Card' }), 'Save Card'); return page.evaluate(() => loadCards().some(c => c.person === 'Anna')); }, 1),
  T('Add a note to a card', 4, async () => { await open(); await tap(page.locator('#nav-cards'), 'Story Cards tab'); await tap(page.locator('.card-row', { hasText:'Anna' }), 'Anna'); await tap(page.locator('#modal-detail button', { hasText:'Add Story Note' }), 'Add Story Note'); await type(page.locator('#modal-note textarea'), 'Called her today'); await tap(page.locator('#modal-note button', { hasText:'Add Note' }), 'Add Note'); return page.evaluate(() => loadCards().find(c => c.person==='Anna').notes.length > 0); }),
  T('Pray through your cards', 2, async () => { await open(); await tap(page.locator('#nav-cards'), 'Story Cards tab'); await tap(page.locator('#view-cards button', { hasText:'Pray these now' }), 'Pray these now'); return page.evaluate(() => document.getElementById('modal-cards-walkthrough').classList.contains('open')); }),
  T('Mark a prayer answered', 3, async () => { await open(); await tap(page.locator('#nav-cards'), 'Story Cards tab'); await tap(page.locator('.card-row', { hasText:'Anna' }), 'Anna'); await tap(page.locator('#modal-detail button', { hasText:'Mark as Answered' }), 'Mark as Answered'); return page.evaluate(() => loadCards().find(c => c.person==='Anna').answered); }),
  T('Find an earlier prayer by a word', 3, async () => { await open(); await tap(page.locator('#hdr-search-btn'), 'Search'); await type(page.locator('#gs-input'), 'Ephesians'); await tap(page.locator('.gs-row').first(), 'result'); return page.evaluate(() => document.getElementById('modal-session')?.classList.contains('open')); }),
  T('Change something you wrote before', 4, async () => { await open(); await tap(page.locator('#dp-content .he-row').first(), 'history row'); await tap(page.locator('#modal-session .sv-pen').first(), '✎'); await type(page.locator('#modal-session .sv-ta'), 'Edited words'); await tap(page.locator('#modal-session .sv-ed-actions .btn-primary'), 'Save'); return page.evaluate(() => JSON.stringify(loadDailySessions()).includes('Edited words')); }, 1),
  T('Begin Weekly Deep Time', 2, async () => { await open(); await tap(page.locator('#nav-pl'), 'Weekly Deep tab'); await tap(page.locator('button', { hasText:'Begin Full Session' }), 'Begin Full Session'); return page.evaluate(() => plMode === 'session'); }),
  T('Wait in silence for a minute', 5, async () => { for(let i=0;i<4;i++){ await tap(page.locator('.pl-nav-next'), 'Next'); } await page.evaluate(() => {}); const pills = page.locator('.silence-widget button', { hasText:'1' }); await tap(pills, '1 min'); return page.evaluate(() => !!_silenceEnd); }, 0),
  T('Look up a verse', 3, async () => { await open(); await tap(page.locator('#bible-fab-btn'), 'Bible'); await type(page.locator('#modal-bible input').first(), 'John 3:16'); await tap(page.locator('#modal-bible button', { hasText:/Go to/ }), 'Go to'); return page.evaluate(() => _bbChapter === 3); }),
  T('Add a verse to your card', 5, async () => { await open(); await tap(page.locator('#nav-cards'), 'Story Cards tab'); await tap(page.locator('#fab-btn'), '＋'); await tap(page.locator('.fh-link', { hasText:'Insert from Bible' }), 'Insert from Bible'); await type(page.locator('#modal-bible input').first(), 'Ps 23:1'); await tap(page.locator('#modal-bible button', { hasText:/Go to/ }), 'Go to'); await tap(page.locator('#modal-bible .bb-dock button', { hasText:/Add/ }), 'Add'); return page.evaluate(() => /23/.test(document.getElementById('f-scripture').value)); }, 1),
  T('Choose a line to carry today', 3, async () => { await open(); await tap(page.locator('.carry-slot .carry-link').filter({ hasText:/^Choose a line/ }), 'Choose a line'); await type(page.locator('#carry-line-input'), 'The Lord is my shepherd'); await tap(page.locator('.carry-slot .carry-add button'), 'Save line'); return page.evaluate(() => !!carryForDay(dateKey(new Date())).line); }),
  T('Make the text bigger', 3, async () => { await open(); await tap(page.locator('#hdr-settings-btn'), 'Settings'); await tap(page.locator('.size-btn[data-size=large]'), 'Large'); return page.evaluate(() => document.documentElement.dataset.textSize === 'large' || localStorage.getItem('text_size') === 'large'); }),
  T('Turn on writing boxes', 2, async () => { await open(); await tap(page.locator('#hdr-settings-btn'), 'Settings'); await tap(page.locator('label.switch-row', { hasText:'Write as I pray' }), 'Write as I pray'); return page.evaluate(() => writeMode()); }, 1),
  T('Back up your prayers', 3, async () => { await open(); await tap(page.locator('#hdr-settings-btn'), 'Settings'); await tap(page.locator('[data-pane=backup]'), 'Backup tab'); const dl = page.waitForEvent('download', { timeout:3000 }).catch(() => null); await tap(page.locator('button[onclick="exportBackup()"]'), 'Download backup'); return !!(await dl); }),
];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport:{ width:VW, height:VH }, hasTouch:true, isMobile:true, deviceScaleFactor:1, acceptDownloads:true });
  page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
  await ctx.addInitScript(() => { const D=Date, fixed=new D(2026,11,8,7,30).getTime(), off=fixed-D.now(); class FD extends D{ constructor(...a){ super(...(a.length?a:[D.now()+off])); } static now(){ return D.now()+off; } } window.Date=FD; });
  await page.goto(URL); await page.waitForTimeout(600);
  // seed: tour seen, one earlier Morning session that mentions Ephesians
  await page.evaluate(() => { localStorage.setItem('tutorial_seen','1'); localStorage.setItem('swipe_hint_seen','1');
    saveDailySessions([{ id:'s1', date:'Dec 1, 2026', dateISO:new Date(2026,11,1,7).toISOString(), type:'daily', plan:'morning', meditationMode:'simple', steps:{ approach:{text:''}, meditation:{ passage:'Ephesians 1:1–6 — …', q_praise:'He chose us' }, prayer:{ adoration:'You are faithful' }, contemplation:{text:''} }, completed:true }]); });
  for(const t of tasks){
    cur = { n:t.n, budget:t.budget, taps:0, scrolls:[], covered:[], small:[], unnamed:[], ok:false, err:'' };
    errs = [];
    try { cur.ok = !!(await t.fn()); } catch(e){ cur.err = e.message.split('\n')[0].slice(0,140); }
    if(errs.length) cur.err += ' pageerror: ' + errs[0];
    const fails = [];
    if(!cur.ok) fails.push('did not complete' + (cur.err ? ` (${cur.err})` : ''));
    if(cur.taps > t.budget) fails.push(`${cur.taps} taps > ${t.budget}`);
    if(cur.scrolls.length > t.scrollsOk) fails.push('had to scroll to: ' + cur.scrolls.join(', '));
    if(cur.covered.length) fails.push('covered: ' + cur.covered.join(', '));
    if(cur.small.length) fails.push('small target: ' + cur.small.join(', '));
    if(cur.unnamed.length) fails.push('no name: ' + cur.unnamed.join(', '));
    results.push({ n:t.n, pass: !fails.length, fails });
    await page.screenshot({ path:`./ux-${results.length}.png` });
  }
  const passed = results.filter(r => r.pass).length;
  results.forEach((r,i) => console.log(`${r.pass?'PASS':'FAIL'} ${String(i+1).padStart(2)} ${r.n}${r.pass?'':'\n        - '+r.fails.join('\n        - ')}`));
  console.log(`\nScore: ${passed}/${tasks.length} = ${Math.round(100*passed/tasks.length)}%`);
  await b.close();
})();
