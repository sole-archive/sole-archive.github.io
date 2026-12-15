// Client code for src/components/ResearchTrends.astro
const $ = (id) => document.getElementById(id);
const root = $('research-trends');
const { papers, vocab, regions } = JSON.parse($('rt-data').textContent);

const YEARS = [...new Set(papers.map((p) => p.year))].sort((a, b) => a - b);
const FIRST = YEARS[0];
const LAST = YEARS.at(-1);
const WINDOW = 5; // volumes pooled per point: a single volume has only 11-25 papers

// ---------- helpers ----------
function svg(tag, attrs = {}, parent) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}
function html(tag, props = {}, parent) {
  const el = Object.assign(document.createElement(tag), props);
  parent?.append(el);
  return el;
}
const plural = (n) => `${n} paper${n === 1 ? '' : 's'}`;
const pct = (v) => `${Math.round(v * 100)}%`;
const closest = (list, distance) => list.reduce((a, b) => (distance(b) < distance(a) ? b : a));
const paperUrl = (p) => `/paper/${encodeURIComponent(p.slug)}`;

const tip = $('rt-tip');
function showTip(e, title, ...lines) {
  tip.replaceChildren(html('b', { textContent: title }), ...lines.map((textContent) => html('span', { textContent })));
  tip.hidden = false;
  const { width, height } = tip.getBoundingClientRect();
  const x = e.clientX + 14 + width > innerWidth ? e.clientX - width - 14 : e.clientX + 14;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, Math.min(e.clientY + 14, innerHeight - height - 8))}px`;
}
const hideTip = () => { tip.hidden = true; };

const dialog = $('rt-dialog');
function listPapers(title, list) {
  hideTip();
  $('rt-dialog-title').textContent = `${title}: ${plural(list.length)}`;
  $('rt-dialog-list').replaceChildren(...[...list].sort((a, b) => b.year - a.year).map((p) => {
    const li = html('li');
    html('a', { href: paperUrl(p), textContent: p.title }, li);
    html('span', { textContent: `${p.authors}, ${p.year}` }, li);
    return li;
  }));
  dialog.showModal();
  dialog.scrollTop = 0;
}
$('rt-dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

// ---------- 1. topic timeline ----------
const MIN_PAPERS = 4;
const windows = YEARS.slice(WINDOW - 1).map((year, i) => {
  const years = YEARS.slice(i, i + WINDOW);
  return { year, from: years[0], papers: papers.filter((p) => years.includes(p.year)) };
});
const NOTES = {
  fields: 'Each paper has one main field.',
  topics: 'Each paper has one or two topics.',
  methods: 'A paper can use more than one method.',
  frameworks: 'Only frameworks that are named or unmistakable in the text are counted, so most papers have none.',
};

function drawTrends(facet) {
  const start = windows[0];
  const end = windows.at(-1);
  const series = Object.entries(vocab[facet])
    .map(([key, label]) => {
      const points = windows.map((w) => {
        const n = w.papers.filter((p) => p[facet].includes(key)).length;
        return { year: w.year, from: w.from, total: w.papers.length, n, share: n / w.papers.length };
      });
      return { label, points, list: papers.filter((p) => p[facet].includes(key)), change: points.at(-1).share - points[0].share };
    })
    .sort((a, b) => b.list.length - a.list.length);
  const shown = series.filter((s) => s.list.length >= MIN_PAPERS);
  const rare = series.filter((s) => s.list.length && s.list.length < MIN_PAPERS);

  const ranked = [...shown].sort((a, b) => b.change - a.change);
  const describe = (s) => `${s.label} (${pct(s.points[0].share)} to ${pct(s.points.at(-1).share)})`;
  const parts = [];
  if (ranked[0].change >= 0.03) parts.push(`Biggest rise: ${describe(ranked[0])}.`);
  if (ranked.at(-1).change <= -0.03) parts.push(`Biggest fall: ${describe(ranked.at(-1))}.`);
  $('rt-shifts').textContent = parts.length
    ? `${start.from}–${start.year} compared with ${end.from}–${end.year}. ${parts.join(' ')}`
    : '';
  $('rt-trends-note').textContent = NOTES[facet]
    + (rare.length ? ` Not shown, because fewer than ${MIN_PAPERS} papers: ${rare.map((s) => s.label).join('; ')}.` : '');

  const top = Math.ceil(Math.max(...shown.flatMap((s) => s.points.map((p) => p.share))) * 10) / 10;
  const W = 240, H = 92, L = 34, R = 8, T = 8, B = 18;
  const x = (year) => L + ((year - start.year) / (end.year - start.year)) * (W - L - R);
  const y = (share) => H - B - (share / top) * (H - T - B);

  $('rt-multiples').replaceChildren(...shown.map((s) => {
    const latest = s.points.at(-1);
    const card = html('button', { type: 'button', className: 'rt-multiple' });
    card.setAttribute('aria-label', `${s.label}, ${plural(s.list.length)}. ${pct(s.points[0].share)} in ${start.from}–${start.year}, ${pct(latest.share)} in ${end.from}–${end.year}.`);
    html('strong', { textContent: s.label, title: s.label }, card);
    html('span', { textContent: plural(s.list.length) }, card);

    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, card);
    for (const v of [0, top]) {
      svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: 'var(--rt-grid)' }, g);
      svg('text', { x: L - 5, y: y(v) + 4, 'text-anchor': 'end' }, g).textContent = pct(v);
    }
    svg('text', { x: L, y: H - 4 }, g).textContent = start.year;
    svg('text', { x: W - R, y: H - 4, 'text-anchor': 'end' }, g).textContent = end.year;

    const line = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.year).toFixed(1)},${y(p.share).toFixed(1)}`).join('');
    svg('path', { d: `${line}L${x(end.year)},${y(0)}L${x(start.year)},${y(0)}Z`, fill: 'var(--rt-blue)', opacity: 0.1 }, g);
    svg('path', { d: line, fill: 'none', stroke: 'var(--rt-blue)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
    const hair = svg('line', { y1: T, y2: H - B, stroke: 'var(--rt-muted)', visibility: 'hidden' }, g);
    const dot = svg('circle', { r: 4, fill: 'var(--rt-blue)', stroke: '#fff', 'stroke-width': 2 }, g);
    const place = (p, hovering) => {
      dot.setAttribute('cx', x(p.year));
      dot.setAttribute('cy', y(p.share));
      hair.setAttribute('x1', x(p.year));
      hair.setAttribute('x2', x(p.year));
      hair.setAttribute('visibility', hovering ? 'visible' : 'hidden');
    };
    place(latest, false);

    card.addEventListener('pointermove', (e) => {
      const box = g.getBoundingClientRect();
      const px = ((e.clientX - box.left) / box.width) * W;
      const p = closest(s.points, (q) => Math.abs(x(q.year) - px));
      place(p, true);
      showTip(e, pct(p.share), s.label, `${p.n} of ${p.total} papers, ${p.from}–${p.year}`);
    });
    card.addEventListener('pointerleave', () => { hideTip(); place(latest, false); });
    card.addEventListener('click', () => listPapers(s.label, s.list));
    return card;
  }));
}
$('rt-facets').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  for (const b of $('rt-facets').children) b.setAttribute('aria-pressed', String(b === button));
  drawTrends(button.dataset.facet);
});

// ---------- 2. languages ----------
const TOP = 20;
let showAll = false;
const languages = [...new Set(papers.flatMap((p) => p.languages))].map((name) => {
  const list = papers.filter((p) => p.languages.includes(name));
  const perYear = new Map();
  for (const p of list) perYear.set(p.year, (perYear.get(p.year) || 0) + 1);
  return { name, family: vocab.families[name], list, perYear, first: Math.min(...perYear.keys()) };
});
const SORTS = {
  count: (a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name),
  recent: (a, b) => b.first - a.first || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
};

function drawLanguages() {
  const family = $('rt-family').value;
  const rows = languages.filter((l) => !family || l.family === family).sort(SORTS[$('rt-sort').value]);
  const shown = showAll ? rows : rows.slice(0, TOP);
  const more = $('rt-lang-more');
  more.hidden = rows.length <= TOP;
  more.textContent = showAll ? `Show first ${TOP}` : `Show all ${rows.length}`;

  const host = $('rt-languages');
  const W = host.clientWidth || 800;
  const narrow = W < 560;
  const L = narrow ? 130 : 200, R = 40, ROW = 28, T = 22;
  const H = T + shown.length * ROW;
  const maxName = narrow ? 17 : 27;
  const x = (year) => L + 12 + ((year - FIRST) / (LAST - FIRST)) * (W - L - R - 24);
  const g = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Languages by year' });

  const ticks = narrow ? [FIRST, LAST] : [FIRST, 2005, 2010, 2015, 2020, LAST];
  for (const year of ticks) {
    svg('line', { x1: x(year), x2: x(year), y1: T - 4, y2: H, stroke: 'var(--rt-grid)' }, g);
    svg('text', { x: x(year), y: 11, 'text-anchor': 'middle' }, g).textContent = year;
  }
  shown.forEach((l, i) => {
    const row = svg('g', { class: 'rt-langrow', tabindex: 0, role: 'button', 'aria-label': `${l.name}, ${plural(l.list.length)}`, transform: `translate(0,${T + i * ROW})` }, g);
    svg('rect', { width: W, height: ROW, rx: 4 }, row);
    svg('text', { x: 6, y: 18, class: 'rt-name' }, row).textContent = l.name.length > maxName ? `${l.name.slice(0, maxName - 1)}…` : l.name;
    svg('line', { x1: x(FIRST), x2: x(LAST), y1: ROW / 2, y2: ROW / 2, stroke: 'var(--rt-grid)' }, row);
    for (const [year, n] of l.perYear) {
      svg('circle', { cx: x(year), cy: ROW / 2, r: (narrow ? 2.75 : 4) * Math.sqrt(n), fill: 'var(--rt-blue)', stroke: '#fff', 'stroke-width': 1.5 }, row);
    }
    svg('text', { x: W - 6, y: 18, 'text-anchor': 'end', class: 'rt-name' }, row).textContent = l.list.length;

    row.addEventListener('pointermove', (e) => {
      const px = e.clientX - g.getBoundingClientRect().left;
      const year = closest([...l.perYear.keys()], (v) => Math.abs(x(v) - px));
      const total = `${plural(l.list.length)} in total, ${l.family}`;
      if (Math.abs(x(year) - px) <= 14) showTip(e, `${plural(l.perYear.get(year))} in ${year}`, l.name, total);
      else showTip(e, l.name, total);
    });
    row.addEventListener('pointerleave', hideTip);
    row.addEventListener('click', () => listPapers(l.name, l.list));
    row.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      listPapers(l.name, l.list);
    });
  });
  host.replaceChildren(g);
}
$('rt-family').addEventListener('change', () => { showAll = false; drawLanguages(); });
$('rt-sort').addEventListener('change', drawLanguages);
$('rt-lang-more').addEventListener('click', () => { showAll = !showAll; drawLanguages(); });

// ---------- 3. map ----------
// Three hues + gray is the most that stays distinguishable for colour-blind readers in a scatter.
const GROUPS = [
  { label: 'Syntax & morphology', color: 'var(--rt-blue)', fields: ['syntax', 'morphology'] },
  { label: 'Semantics & pragmatics', color: 'var(--rt-orange)', fields: ['semantics'] },
  { label: 'Phonology & phonetics', color: 'var(--rt-aqua)', fields: ['phonology'] },
];
const OTHER = { label: 'Acquisition, processing, society & other', color: 'var(--rt-gray)' };
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const topicNames = (p) => p.topics.map((t) => vocab.topics[t]);
const mapped = papers.filter((p) => p.xy).map((p) => ({
  paper: p,
  group: GROUPS.find((g) => g.fields.includes(p.fields[0])) ?? OTHER,
  text: fold([p.title, p.authors, vocab.fields[p.fields[0]], ...topicNames(p), ...p.languages].join(' | ')),
}));
const hiddenGroups = new Set();
const slider = $('rt-year');
slider.max = YEARS.length; // 0 = all years
let visible = mapped;
let selected = null;

for (const group of [...GROUPS, OTHER]) {
  const button = html('button', { type: 'button' }, $('rt-legend'));
  button.setAttribute('aria-pressed', 'true');
  html('i', {}, button).style.background = group.color;
  button.append(group.label);
  button.addEventListener('click', () => {
    if (!hiddenGroups.delete(group)) hiddenGroups.add(group);
    button.setAttribute('aria-pressed', String(!hiddenGroups.has(group)));
    updateMap();
  });
}

function drawMap() {
  const host = $('rt-map');
  const W = host.clientWidth || 800;
  const H = Math.round(Math.max(380, Math.min(W * 0.6, 640)));
  const pad = 28;
  const x = (v) => pad + v * (W - 2 * pad);
  const y = (v) => H - pad - v * (H - 2 * pad);
  const g = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Map of ${mapped.length} papers by similarity. The list button below gives a text version.` });

  for (const m of mapped) {
    m.x = x(m.paper.xy[0]);
    m.y = y(m.paper.xy[1]);
    m.dot = svg('circle', { cx: m.x, cy: m.y, r: 5, fill: m.group.color, stroke: '#fff', 'stroke-width': 1.5 }, g);
  }
  const placed = [];
  for (const r of regions) {
    const text = vocab.topics[r.topic];
    const half = text.length * 3.6;
    const cx = Math.max(half + 6, Math.min(W - half - 6, x(r.x)));
    const cy = y(r.y);
    if (placed.some((p) => Math.abs(p.cx - cx) < p.half + half && Math.abs(p.cy - cy) < 18)) continue;
    placed.push({ cx, cy, half });
    svg('text', { class: 'rt-region', x: cx, y: cy }, g).textContent = text;
  }

  const ring = svg('circle', { r: 9, fill: 'none', stroke: 'var(--rt-ink)', 'stroke-width': 2 }, g);
  const mark = (m) => {
    ring.setAttribute('visibility', m ? 'visible' : 'hidden');
    if (m) { ring.setAttribute('cx', m.x); ring.setAttribute('cy', m.y); }
  };
  const nearest = (e) => {
    if (!visible.length) return null;
    const box = g.getBoundingClientRect();
    const distance = (m) => Math.hypot(m.x - (e.clientX - box.left), m.y - (e.clientY - box.top));
    const m = closest(visible, distance);
    return distance(m) < 24 ? m : null;
  };
  g.addEventListener('pointermove', (e) => {
    const m = nearest(e);
    mark(m ?? selected);
    if (m) showTip(e, m.paper.title, `${m.paper.authors}, ${m.paper.year}`, topicNames(m.paper).join(', '));
    else hideTip();
  });
  g.addEventListener('pointerleave', () => { hideTip(); mark(selected); });
  g.addEventListener('click', (e) => { selected = nearest(e); mark(selected); showSelected(); });
  host.replaceChildren(g);
  updateMap();
  mark(selected);
}

function showSelected() {
  const box = $('rt-selected');
  if (!selected) { box.textContent = 'Select a dot to see the paper.'; return; }
  const p = selected.paper;
  box.replaceChildren(html('a', { href: paperUrl(p), textContent: p.title }), html('br'),
    `${p.authors}, ${p.year}. ${[...topicNames(p), ...p.languages].join(', ')}`);
}

function updateMap() {
  const year = YEARS[slider.value - 1];
  const query = fold($('rt-search').value.trim());
  $('rt-year-label').textContent = year ?? 'All years';
  slider.setAttribute('aria-valuetext', String(year ?? 'All years'));
  visible = mapped.filter((m) => !hiddenGroups.has(m.group) && (!year || m.paper.year === year) && (!query || m.text.includes(query)));
  const on = new Set(visible);
  for (const m of mapped) {
    m.dot?.setAttribute('opacity', on.has(m) ? 0.9 : 0.12);
    m.dot?.setAttribute('r', on.has(m) && visible.length < 60 ? 6.5 : 5);
  }
  const list = $('rt-map-list');
  list.textContent = visible.length ? `List ${plural(visible.length)}` : 'No papers match';
  list.disabled = !visible.length;
}
$('rt-search').addEventListener('input', updateMap);
$('rt-map-list').addEventListener('click', () => listPapers('On the map', visible.map((m) => m.paper)));

let timer = null;
function stop() {
  clearInterval(timer);
  timer = null;
  $('rt-play').textContent = 'Play';
}
slider.addEventListener('input', () => { stop(); updateMap(); });
$('rt-play').addEventListener('click', () => {
  if (timer) { stop(); return; }
  $('rt-play').textContent = 'Pause';
  const step = () => {
    const next = Number(slider.value) + 1;
    const done = next > YEARS.length;
    slider.value = done ? 0 : next;
    updateMap();
    if (done) stop();
  };
  timer = setInterval(step, 1100);
  step();
});

// ---------- start ----------
drawTrends('fields');
drawLanguages();
drawMap();
showSelected();
let width = root.clientWidth;
new ResizeObserver(() => {
  if (root.clientWidth === width) return;
  width = root.clientWidth;
  drawLanguages();
  drawMap();
}).observe(root);
