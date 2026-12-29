export const page = String.raw`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ChuckNorris · Deck</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1240px;padding:32px 5%;background:#101415;color:#f4f5ee;font:16px/1.5 system-ui}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}
header{padding-bottom:22px;border-bottom:1px solid #394142}strong{letter-spacing:-.04em;font-size:22px}
strong:before{content:'// ';color:#cefa71}small,code,#live{font:13px/1.6 ui-monospace,monospace;color:#cefa71}
h1{font-size:clamp(32px,5vw,52px);letter-spacing:-.055em;margin:30px 0 18px}
h2{margin:0;font-size:22px}#grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(335px,100%),1fr));gap:16px}
article{background:#1a2021;border:1px solid #343e3f;border-radius:14px;padding:22px;min-width:0;overflow-wrap:anywhere}
progress{width:100%;height:7px;accent-color:#cefa71;margin:16px 0}
p{margin:0;padding:10px 0;border-bottom:1px solid #343e3f}.done{color:#93a09a}
pre{font:13px/1.65 ui-monospace,monospace;white-space:pre-wrap;color:#bfcbc9}
summary{cursor:pointer;color:#b6cfed;margin-top:16px}
#flow{display:flex;gap:7px;flex-wrap:wrap;margin:22px 0}span{font-size:13px;padding:5px 10px;background:#242c2c;border-radius:6px}
.completed{color:#cefa71}.in_progress{background:#cefa71;color:#101415}.failed,.paused{color:#ff987a}
</style>
<header><strong>ChuckNorris / Deck</strong><div role="status" id="live">Connecting…</div></header>
<main><h1>Mission control</h1><small id="run"></small><div id="flow"></div><section id="grid"></section></main>
<script>
const byId = id => document.getElementById(id);
function add(parent, tag, value) {
  const el = document.createElement(tag);
  el.textContent = value || '';
  parent.append(el);
  return el;
}
let previous;
function render(state) {
  const flow = byId('flow'), grid = byId('grid');
  const expanded = new Set([...grid.querySelectorAll('details[open]')].map(d => d.dataset.id));
  flow.replaceChildren(); grid.replaceChildren();
  byId('run').textContent = [state.provider || 'No BMAD run',state.waiting,state.decks.length+(state.decks.length===1?' tentacle':' tentacles')].filter(Boolean).join('  /  ');
  for (const s of [...(state.steps || []), ...state.stories]) {
    add(flow,'span',s.id+' · '+s.status).className = s.status;
  }
  if (!state.decks.length) add(grid,'code','Start with: chucknorris deck create api "API contracts"');
  for (const deck of state.decks) {
    const card = add(grid,'article'), bar = add(card,'nav');
    add(bar,'h2',deck.id);
    const done = deck.tasks.filter(t=>t.done).length;
    add(bar,'small',done+' / '+deck.tasks.length+' complete');
    const progress = add(card,'progress'); progress.max = deck.tasks.length || 1; progress.value = done;
    progress.setAttribute('aria-label', deck.id+' tasks');
    for (const t of deck.tasks) add(card,'p',(t.done?'✓ ':'○ ')+t.index+'  '+t.text+(t.status?' · '+t.status:'')).className=t.done?'done':'';
    if (!deck.tasks.length) add(card,'code','chucknorris deck add '+deck.id+' "First task"');
    if (deck.messages) {
      const details = add(card,'details'); details.dataset.id = deck.id; details.open = expanded.has(deck.id);
      add(details,'summary','Worker handoffs'); add(details,'pre',deck.messages);
    }
  }
}
async function refresh() {
  try {
    const response = await fetch('state');
    if (!response.ok) throw Error();
    const body = await response.text();
    if (body !== previous) render(JSON.parse(body));
    previous = body;
    byId('live').textContent='● Live · '+new Date().toLocaleTimeString();
  } catch { byId('live').textContent='Cannot refresh · retrying'; }
  setTimeout(refresh,3000);
}
refresh();
</script></html>`;
