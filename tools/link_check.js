// Link check — serve the repo on :8899 (python3 -m http.server 8899), then node tools/link_check.js [filter]
// Opens every screen and sheet with sample data, taps every visible link and button,
// and reports any tap that changes nothing (no sheet, screen, text, field, storage,
// copy, share, download or file picker) or throws a page error.
const { chromium } = require('playwright');
const URL = 'http://localhost:8899/index.html';
// argv[2]: a name filter, or a range of state numbers such as 0-20.
const ARG = process.argv[2] || '';
const RANGE = /^\d+-\d+$/.test(ARG) ? ARG.split('-').map(Number) : null;
const FILTER = RANGE ? '' : ARG;
const pick = (s, i) => RANGE ? (i >= RANGE[0] && i <= RANGE[1]) : s.name.includes(FILTER);
let page, errs = [], ext = 0;

const CAND = 'button, a[href], [onclick], [role=button], summary, input[type=checkbox], input[type=radio], input[type=file], label[for]';

// ── Sample data, made by using the app itself ──
async function buildSeed(){
  await page.goto(URL); await page.waitForTimeout(800);
  return page.evaluate(async () => {
    localStorage.clear(); localStorage.setItem('tutorial_seen','1'); localStorage.setItem('write_mode','on');
    const now = Date.now();
    saveCards([
      { id:'c1', person:'Nick', category:'friend', scripture:'Romans 10:13', askHeart:'that he would know You', askCirc:'a new job', perspAttr:'faithful', perspTrust:'his future', dateStarted:'Oct 1, 2026', answered:false, notes:[{date:'Oct 2, 2026', text:'Called him'}] },
      { id:'c2', person:'Mum', category:'family', scripture:'Psalm 23:1 — The Lord is my shepherd', askHeart:'peace', askCirc:'healing', perspAttr:'good', perspTrust:'her health', dateStarted:'Sep 1, 2026', answered:false, notes:[] },
      { id:'c3', person:'Church plant', category:'church', scripture:'', askHeart:'', askCirc:'', perspAttr:'', perspTrust:'', dateStarted:'Aug 1, 2026', answered:true, notes:[{date:'Sep 9, 2026', text:'🎉 Prayer answered!'}] }
    ]);
    const fill = () => document.querySelectorAll('#dp-content textarea, #pl-content textarea').forEach((t,i) => {
      if(!t.value){ t.value = 'Grace and truth word ' + i; t.dispatchEvent(new Event('input',{bubbles:true})); } });
    for(const plan of ['morning','starter','evening']){
      await dpStart(plan); await new Promise(r=>setTimeout(r,400));
      for(let i=0;i<40 && dpMode==='session';i++){ fill(); dpNext(); await new Promise(r=>setTimeout(r,120)); }
      dpReturnHome && dpReturnHome();
    }
    plStartNew(); await new Promise(r=>setTimeout(r,300));
    for(let i=0;i<40 && plMode==='session';i++){ fill(); plNext(); await new Promise(r=>setTimeout(r,120)); }
    localStorage.removeItem('write_mode');
    const dump = {}; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); dump[k]=localStorage.getItem(k); }
    return dump;
  });
}

// ── States: each is code run after a fresh load with the sample data ──
const S = (name, code) => ({ name, code });
const dpTo = (plan, n) => `localStorage.removeItem('daily_draft'); localStorage.removeItem('pl_draft'); showView('daily'); await w(200); await dpStart('${plan}'); await w(400); for(let i=0;i<${n};i++){ dpNext(); await w(120); }`;
const plTo = (n, quick) => `localStorage.removeItem('daily_draft'); localStorage.removeItem('pl_draft'); showView('pl'); await w(200); ${quick?'plStartQuick()':'plStartNew()'}; await w(300); for(let i=0;i<${n};i++){ plNext(); await w(120); }`;
const STATES = [
  S('Daily home', `showView('daily')`),
  S('Story Cards', `showView('cards')`),
  S('Weekly home', `showView('pl')`),
  S('Reflect', `showView('reflect')`),
  S('Reflect opened', `showView('reflect'); await w(500); document.querySelectorAll('#view-reflect details').forEach(d=>d.open=true)`),
  S('Guide', `showView('guide')`),
  S('Guide opened', `showView('guide'); await w(300); document.querySelectorAll('#view-guide details').forEach(d=>d.open=true)`),
  S('Card detail', `showView('cards'); openDetail('c1')`),
  S('Card detail (answered)', `showView('cards'); openDetail('c3')`),
  S('New card form', `showView('cards'); openNewCard()`),
  S('Edit card form', `showView('cards'); openEditCard('c1')`),
  S('Note editor', `showView('cards'); openDetail('c1'); await w(300); openNote()`),
  S('Quick actions', `showView('cards'); openQuickActions('c1')`),
  S('Pray these now — front', `showView('cards'); openCardsWalkthrough()`),
  S('Pray these now — back', `showView('cards'); openCardsWalkthrough(); await w(500); flipCard && flipCard()`),
  S('Settings · Appearance', `openSettings()`),
  S('Settings · Export', `openSettings(); setSettingsPane('export')`),
  S('Settings · Backup', `openSettings(); setSettingsPane('backup')`),
  S('Attributes', `openAttributes(null)`),
  S('Attributes · Jealous', `openAttributes(null,'jealous')`),
  S('Search Me', `openExam(null)`),
  S('Search Me · I', `openExam(null, COMMANDMENTS[0].key)`),
  S('Search Me · X', `openExam(null, COMMANDMENTS[9].key)`),
  S('Teach Us to Pray', `openTeach(null)`),
  S('Teach · first', `openTeach(null, TEACH_PRAYERS[0].key)`),
  S('Teach · Paul', `openTeach(null, TEACH_PRAYERS[7].key)`),
  S('Needs of the Heart', `openHeartChart()`),
  S('Feelings picker', `openEmotionPicker('approach')`),
  S('Bible · books', `openBibleBrowser()`),
  S('Bible · John 3', `openBibleBrowser(); await w(300); await bbJumpTo('Bible_43_John', 3, [16])`),
  S('Bible · feeling', `openBibleBrowser(); await w(300); document.querySelector('#modal-bible [onclick*="bbFeel"]')?.click()`),
  S('Search', `openGlobalSearch(); await w(300); const i=document.getElementById('gs-input'); i.value='grace'; i.dispatchEvent(new Event('input',{bubbles:true}))`),
  S('Meditations export', `openMedExport()`),
  S('Sit with it', `carrySitOpen()`),
  S('Earlier lines', `carryHistOpen()`),
  S('Psalter', `openPsalter()`),
  S('Reading plan', `openReadingPlan()`),
  S('Prayer library', `openPrayerLibrary('praise', null)`),
  S('Scripture lookup', `lookupScripture('John 3:16')`),
  S('Technique · word', `showMeditationTechnique('wordstress')`),
  S('Technique · paraphrase', `showMeditationTechnique('paraphrase')`),
  S('Technique · love', `showMeditationTechnique('love')`),
  S('Petition · come', `showPetitionExplanation('come')`),
  S('Tour', `showTutorial()`),
  S('Past Morning', `viewDailySession(loadDailySessions().find(s=>s.plan==='morning').id)`),
  S('Past Starter', `viewDailySession(loadDailySessions().find(s=>s.plan==='starter').id)`),
  S('Past Evening', `viewDailySession(loadDailySessions().find(s=>s.plan==='evening').id)`),
  S('Past Weekly', `viewSession(loadSessions()[0].id)`),
  ...Array.from({length:6}, (_,i) => S(`Morning screen ${i+1}`, dpTo('morning', i))),
  ...Array.from({length:7}, (_,i) => S(`Starter screen ${i+1}`, dpTo('starter', i))),
  ...Array.from({length:3}, (_,i) => S(`Evening screen ${i+1}`, dpTo('evening', i))),
  S('Morning done', dpTo('morning', 6)),
  ...Array.from({length:15}, (_,i) => S(`Weekly screen ${i+1}`, plTo(i))),
  S('Weekly quick 1', plTo(0, true)),
  S('Weekly done', plTo(40)),
  S('Attributes from Adoration', `${dpTo('morning', 3)}; openAttributes('dp-field-adoration','faithful')`),
  S('Search Me from Confession', `${dpTo('morning', 3)}; openExam('dp-field-confession', COMMANDMENTS[0].key)`),
  S('Teach from Petition', `${dpTo('morning', 3)}; openTeach('dp-field-petition', TEACH_PRAYERS[0].key)`),
  S('Library from Adoration', `localStorage.setItem('write_mode','on'); ${dpTo('morning', 5)}; openPrayerLibrary('praise','dp-field-adoration')`),
  S('Focus mode', `localStorage.setItem('write_mode','on'); ${dpTo('morning', 5)}; openFocusCompose('dp-field-adoration')`),
  S('Morning screens, writing', `localStorage.setItem('write_mode','on'); ${dpTo('morning', 5)}`),
];

// ── One state: load, run its code, collect the tappable controls in view ──
async function load(seed, st){
  await page.evaluate(seed => { localStorage.clear(); for(const k in seed) localStorage.setItem(k, seed[k]); }, seed);
  await page.goto(URL); await page.waitForTimeout(700);
  if(process.env.VERBOSE) console.log('  load', st.name);
  await page.evaluate(`(async()=>{ const w=ms=>new Promise(r=>setTimeout(r,ms)); ${st.code} })()`);
  if(process.env.VERBOSE) console.log('  loaded');
  await page.waitForTimeout(600);
}
async function candidates(){
  return page.evaluate(CAND => {
    const open = [...document.querySelectorAll('.modal-bg.open')].sort((a,b)=>(+a.style.zIndex||200)-(+b.style.zIndex||200));
    const roots = open.length ? [open[open.length-1]] : [document.body];
    if(!open.length && document.body.classList.contains('in-session')){} // session bar/foot are in body
    const out = [];
    roots.forEach(root => root.querySelectorAll(CAND).forEach(el => {
      if(!open.length && el.closest('.modal-bg')) return;
      if(el.closest('[hidden]') || el.disabled) return;
      if(el.closest('#undo-toast:not(.show), #toast:not(.show), #update-toast:not(.show)')) return;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if(r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return;
      if(el.parentElement && el.parentElement.closest(CAND) && !el.matches('input')) return;   // nested inside another control
      const g = (el.getAttribute('onclick')||'').match(/^\s*([\w.$]+)\s*\(/);
      el.__grp = g ? g[1] : '';
      out.push((el.getAttribute('aria-label') || el.innerText || el.value || el.title || (el.tagName+' '+(el.getAttribute('onclick')||el.className||''))).replace(/\s+/g,' ').trim().slice(0,50));
    }));
    window.__cands = [];
    roots.forEach(root => root.querySelectorAll(CAND).forEach(el => {
      if(!open.length && el.closest('.modal-bg')) return;
      if(el.closest('[hidden]') || el.disabled) return;
      if(el.closest('#undo-toast:not(.show), #toast:not(.show), #update-toast:not(.show)')) return;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if(r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return;
      if(el.parentElement && el.parentElement.closest(CAND) && !el.matches('input')) return;
      window.__cands.push(el);
    }));
    return out;
  }, CAND);
}
async function snap(){
  return page.evaluate(() => {
    let h = 0; const s = document.body.innerHTML; for(let i=0;i<s.length;i+=3) h = (h*31 + s.charCodeAt(i))|0;
    let ls = 0; for(let i=0;i<localStorage.length;i++){ const v = localStorage.key(i)+localStorage.getItem(localStorage.key(i)); for(let j=0;j<v.length;j+=7) ls=(ls*31+v.charCodeAt(j))|0; }
    const vals = [...document.querySelectorAll('textarea, input')].map(e=>e.type==='checkbox'?e.checked:e.value).join('|');
    const sc = [...document.querySelectorAll('.modal-bg.open .modal')].map(m=>m.scrollTop).join(',');
    return JSON.stringify([h, s.length, ls, vals.length, vals.slice(0,400), sc, window.scrollY, window.__ext||0, document.activeElement?.id||'']);
  });
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport:{ width:390, height:844 }, deviceScaleFactor:1, hasTouch:true, acceptDownloads:true });
  await ctx.addInitScript(() => {
    window.__ext = 0;
    const bump = () => { window.__ext++; return Promise.resolve(); };
    try { navigator.clipboard.writeText = bump; } catch(e){}
    Object.defineProperty(navigator, 'share', { value: bump, configurable:true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable:true });
    window.print = () => window.__ext++;
    window.open = () => { window.__ext++; return null; };
    document.execCommand = () => { window.__ext++; return true; };
  });
  const fresh = async () => { page = await ctx.newPage();
    page.on('pageerror', e => errs.push(e.message));
    page.on('download', () => ext++); page.on('filechooser', () => ext++); page.on('popup', p => { ext++; p.close(); }); };
  await fresh();
  const seed = await buildSeed();
  if(errs.length){ console.log('Errors while making sample data:', errs); errs = []; }
  const problems = []; let total = 0;
  const report = p => { problems.push(p); console.log('  ✗', p[0], '·', JSON.stringify(p[1]), '→', p[2]); };
  for(const st of STATES.filter(pick)){
    if(page.isClosed()){ report([st.name, '(state)', 'the page had closed after the previous screen']); await fresh(); }
    try { await load(seed, st); } catch(e){ report([st.name, '(state)', 'could not open: ' + e.message.split('\n')[0]]); continue; }
    const names = await candidates();
    // Long repeated grids (150 psalms, 66 books): try three of each kind, not all.
    const grp = await page.evaluate(() => window.__cands.map(e => (e.getAttribute('onclick')||'').match(/^\s*([\w.$]+)\s*\(/)?.[1] || ''));
    const seen = {};
    let dirty = false;
    for(let i = 0; i < names.length; i++){
      if(grp[i]){ seen[grp[i]] = (seen[grp[i]]||0) + 1; if(seen[grp[i]] > 3) continue; }
      if(page.isClosed()){ report([st.name, names[i-1], 'closed the page']); await fresh(); dirty = true; }
      if(dirty){ await load(seed, st); const again = await candidates(); if(again[i] !== names[i]){ const j = again.indexOf(names[i]); if(j < 0){ report([st.name, names[i], 'could not find it again after reload']); continue; }
          await page.evaluate(([i,j]) => { const t = window.__cands[i]; window.__cands[i] = window.__cands[j]; window.__cands[j] = t; }, [i,j]); } }
      if(!(await page.evaluate(i => window.__cands[i]?.isConnected, i))){ const again = await candidates(); const j = again.indexOf(names[i]); if(j < 0) continue; await page.evaluate(([i,j]) => { window.__cands[i] = window.__cands[j]; }, [i,j]); }
      if(process.env.VERBOSE) console.log('   ·', i, names[i]);
      const before = await snap(); const ext0 = ext; const e0 = errs.length;
      const url0 = page.url();
      try {
        await page.evaluate(i => { const el = window.__cands[i]; el.scrollIntoView({ block:'center' }); }, i);
        const box = await page.evaluate(i => { const r = window.__cands[i].getBoundingClientRect(); return { x:r.left+r.width/2, y:r.top+r.height/2 }; }, i);
        const clipped = await page.evaluate(i => { const el = window.__cands[i], r = el.getBoundingClientRect(), x = r.left+r.width/2, y = r.top+r.height/2;
          for(let a = el.parentElement; a; a = a.parentElement){ const cs = getComputedStyle(a); if(/hidden|clip|auto|scroll/.test(cs.overflow+cs.overflowY)){ const q = a.getBoundingClientRect(); if(x < q.left || x > q.right || y < q.top || y > q.bottom) return true; } if(a.tagName==='DETAILS' && !a.open && !el.closest('summary')) return true; }
          return false; }, i);
        if(clipped){ continue; }
        const hit = await page.evaluate(({i,x,y}) => { const el = window.__cands[i], t = document.elementFromPoint(x,y); const ok = !!t && (t===el || el.contains(t) || t.contains(el) || t.closest('label')?.control===el || (el.tagName==='INPUT' && t.closest('label') && t.closest('label').contains(el))); return ok ? true : (t ? (t.id||'')+'.'+String(t.className).slice(0,40)+' '+(t.innerText||'').slice(0,25).replace(/\s+/g,' ') : 'nothing'); }, { i, ...box });
        if(hit === true) await page.mouse.click(box.x, box.y);
        else { report([st.name, names[i], 'covered by ' + hit + ' (tapped through code)']); await page.evaluate(i => window.__cands[i].click(), i); }
      } catch(e){ report([st.name, names[i], 'tap failed: ' + e.message.split('\n')[0]]); dirty = true; continue; }
      await page.waitForTimeout(450);
      total++;
      const after = page.url() !== url0 ? 'nav' : await snap();
      if(errs.length > e0) report([st.name, names[i], 'page error: ' + errs.slice(e0).join(' / ')]);
      const wasOn = await page.evaluate(i => { const el = window.__cands[i]; return !!el && (el.classList.contains('on') || el.classList.contains('active') || el.classList.contains('sel') || el.getAttribute('aria-pressed')==='true' || el.getAttribute('aria-selected')==='true' || el.getAttribute('aria-checked')==='true'); }, i).catch(()=>false);
      if(after === before && ext === ext0 && !wasOn) report([st.name, names[i], 'nothing happened']);
      dirty = after !== before || ext !== ext0;
      if(page.url() !== url0) { await page.goto(URL); dirty = true; }
    }
    process.stdout.write(`${st.name}: ${names.length} controls\n`);
  }
  console.log(`\nTapped ${total} controls in ${STATES.filter(pick).length} states.`);
  console.log(problems.length ? `\n${problems.length} problems:` : '\nNo problems.');
  problems.forEach(p => console.log(' -', p[0], '·', JSON.stringify(p[1]), '→', p[2]));
  await b.close();
})();
