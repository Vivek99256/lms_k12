// Builds the human listening sheet for the Phase 1 samples: one self-contained HTML file next to the WAVs.
//   node tests/make_listening_sheet.mjs <samplesDir>
// Reads <samplesDir>/manifest.json (from make_samples.mjs) and the per-run render manifests in <samplesDir>/_work/*/audio/manifest.json
// (token start/end times), then writes <samplesDir>/listening-sheet.html. Open it in a browser from that folder.
// The sheet plays each clip, highlights the SHOWN words at the times the voice speaks them (so a person can judge sync), and records a verdict per clip.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: node make_listening_sheet.mjs <samplesDir>'); process.exit(2); }
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

// clip id -> sentence timings (tokens) from the render manifests
const timings = new Map();
const work = path.join(dir, '_work');
if (fs.existsSync(work)) {
  for (const run of fs.readdirSync(work)) {
    const f = path.join(work, run, 'audio', 'manifest.json');
    if (!fs.existsSync(f)) continue;
    for (const sc of JSON.parse(fs.readFileSync(f, 'utf8')).scenes ?? []) {
      timings.set(sc.id, (sc.sentences ?? []).flatMap((s) => (s.tokens ?? []).map((t) => ({text: t.text, start: t.start, end: t.end}))));
    }
  }
}
const clips = manifest.clips.map((c) => ({...c, tokens: timings.get(c.clip) ?? []}));
const data = JSON.stringify({generated: manifest.generated, purpose: manifest.purpose, credits: manifest.credits, clips}).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Phase 1 listening sheet</title>
<style>
:root{--bg:#f7f6f2;--card:#fff;--ink:#1c1c1a;--mute:#5d5d57;--line:#d9d7cf;--accent:#1f5f8b;--ok:#2d6a3e;--bad:#a1342b}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--ink)}
header{padding:20px 24px;border-bottom:1px solid var(--line);background:var(--card)}h1{font-size:20px;margin:0 0 6px}
p{margin:4px 0;color:var(--mute)}main{max-width:1080px;margin:0 auto;padding:16px 24px 80px}
.bar{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:12px 0}
button,select{font:inherit;padding:6px 12px;border:1px solid var(--line);background:var(--card);border-radius:6px;cursor:pointer}
button:focus-visible,select:focus-visible,input:focus-visible,textarea:focus-visible,audio:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button.primary{background:var(--accent);color:#fff;border-color:var(--accent)}
.clip{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px 16px;margin:12px 0}
.meta{font-size:13px;color:var(--mute);display:flex;gap:10px;flex-wrap:wrap}.tag{border:1px solid var(--line);border-radius:4px;padding:0 6px}
.shown{font-size:20px;margin:8px 0;line-height:1.7}.shown span{padding:1px 3px;border-radius:3px}.shown span.on{background:#ffe08a}
.row{margin:6px 0;font-size:14px}.row b{display:inline-block;min-width:112px;color:var(--mute);font-weight:600}
.verdict{display:flex;gap:14px;flex-wrap:wrap;margin:10px 0 4px}.verdict label{display:flex;gap:6px;align-items:center}
textarea{width:100%;min-height:44px;font:inherit;padding:6px;border:1px solid var(--line);border-radius:6px}
audio{width:100%;margin-top:6px}.review{color:var(--bad);font-size:13px}
.count{font-weight:600}
</style></head><body>
<header><h1>Phase 1 listening sheet</h1>
<p id="purpose"></p>
<p>Listen to each clip, then choose one verdict. "Words" means the right words are said in the right order. "Natural" means it sounds like a teacher, not a machine reading symbols. Watch the yellow highlight: it should sit on the word you hear.</p>
<p>Hindi and Gujarati clips were drafted without a native speaker. Please judge the wording as well as the sound.</p></header>
<main>
<div class="bar"><label>Show <select id="filter"><option value="all">all clips</option><option value="en-IN">English</option><option value="hi-IN">Hindi</option><option value="gu-IN">Gujarati</option><option value="raw">raw symbols (the contrast)</option><option value="expanded">expanded words</option><option value="todo">not judged yet</option></select></label>
<span class="count" id="count"></span><button class="primary" id="export">Download results</button><button id="reset">Clear all verdicts</button></div>
<div id="list"></div></main>
<script>
const DATA=${data};
const KEY='phase1-listening-v1';
const saved=JSON.parse(localStorage.getItem(KEY)||'{}');
document.getElementById('purpose').textContent=DATA.purpose||'';
const VERDICTS=[['ok','Correct and natural'],['natural','Correct words, sounds robotic'],['words','Wrong or missing words'],['unclear','Hard to understand'],['sync','Highlight is out of sync']];
const list=document.getElementById('list');
function render(){
  list.innerHTML='';
  const f=document.getElementById('filter').value;
  let shown=0,done=0;
  for(const c of DATA.clips){
    const st=saved[c.clip]||{};
    if(st.verdict)done++;
    if(f==='en-IN'||f==='hi-IN'||f==='gu-IN'){if(c.language!==f)continue}
    else if(f==='raw'||f==='expanded'){if(c.mode!==f)continue}
    else if(f==='todo'){if(st.verdict)continue}
    shown++;
    const el=document.createElement('div');el.className='clip';el.id=c.clip;
    const tokens=c.tokens.length?c.tokens:c.display.split(/\\s+/).map(t=>({text:t}));
    el.innerHTML='<div class="meta"><span class="tag"></span><span class="tag"></span><span class="tag"></span><span></span></div>'+
      '<div class="shown"></div>'+
      '<div class="row"><b>Engine speaks</b><span class="sp"></span></div>'+
      '<div class="row"><b>You should hear</b><span class="ex"></span></div>'+
      '<audio controls preload="none"></audio>'+
      '<div class="verdict"></div><textarea aria-label="Notes" placeholder="Notes: which word, what you heard instead"></textarea>';
    const tags=el.querySelectorAll('.tag');tags[0].textContent=c.language;tags[1].textContent=c.voice;tags[2].textContent=c.mode;
    el.querySelector('.meta span:last-child').textContent=c.topic+' | '+c.seconds+' s'+(c.review&&c.review.status==='needs-native-review'?' | needs native review':'');
    const shownEl=el.querySelector('.shown');
    tokens.forEach((t,i)=>{const s=document.createElement('span');s.textContent=t.text;s.dataset.i=i;shownEl.append(s,' ')});
    el.querySelector('.sp').textContent=c.spoken;el.querySelector('.ex').textContent=c.expected;
    const au=el.querySelector('audio');au.src=c.file;
    au.addEventListener('timeupdate',()=>{const t=au.currentTime;shownEl.querySelectorAll('span').forEach((s,i)=>{const k=c.tokens[i];s.classList.toggle('on',!!k&&t>=k.start&&t<=k.end)})});
    au.addEventListener('ended',()=>shownEl.querySelectorAll('span').forEach(s=>s.classList.remove('on')));
    const vd=el.querySelector('.verdict');
    for(const [v,l] of VERDICTS){const lab=document.createElement('label');const r=document.createElement('input');r.type='radio';r.name='v-'+c.clip;r.value=v;r.checked=st.verdict===v;
      r.addEventListener('change',()=>{saved[c.clip]=Object.assign(saved[c.clip]||{},{verdict:v});persist()});lab.append(r,l);vd.append(lab)}
    const ta=el.querySelector('textarea');ta.value=st.notes||'';ta.addEventListener('input',()=>{saved[c.clip]=Object.assign(saved[c.clip]||{},{notes:ta.value});persist(true)});
    list.append(el);
  }
  document.getElementById('count').textContent=done+' of '+DATA.clips.length+' judged ('+shown+' shown)';
}
function persist(quiet){localStorage.setItem(KEY,JSON.stringify(saved));if(!quiet)document.getElementById('count').textContent=Object.values(saved).filter(x=>x.verdict).length+' of '+DATA.clips.length+' judged'}
document.getElementById('filter').addEventListener('change',render);
document.getElementById('reset').addEventListener('click',()=>{if(confirm('Clear every verdict and note?')){for(const k in saved)delete saved[k];persist();render()}});
document.getElementById('export').addEventListener('click',()=>{
  const out={exported:new Date().toISOString(),results:DATA.clips.map(c=>({clip:c.clip,language:c.language,voice:c.voice,mode:c.mode,topic:c.topic,display:c.display,spoken:c.spoken,verdict:(saved[c.clip]||{}).verdict||null,notes:(saved[c.clip]||{}).notes||''}))};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));a.download='listening-results.json';a.click()});
render();
</script></body></html>`;
fs.writeFileSync(path.join(dir, 'listening-sheet.html'), html);
console.log(`listening sheet: ${clips.length} clips, ${clips.filter((c) => c.tokens.length).length} with word timings -> ${path.join(dir, 'listening-sheet.html')}`);
