/* =====================================================================
   LUMINA — Interactive Custom SVG Charts Engine
   Works 100% offline with crisp Retina scaling, smooth curves & tooltips
   ===================================================================== */

function createSVGEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

// Smooth Catmull-Rom -> Cubic Bezier path generator
function buildSmoothPath(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

/* Zero-reflow GPU-composited tooltip positioning */
let _ttEl = null;
let _ttLastHtml = '';
let _ttW = 165;
let _ttH = 68;
let _ttRaf = 0;
let _ttX = 0;
let _ttY = 0;

function _flushTooltipPos() {
  _ttRaf = 0;
  if (!_ttEl) return;
  const pad = 16;
  let left = _ttX + pad;
  let top = _ttY - _ttH - 12;
  if (left + _ttW > window.innerWidth - 12) left = _ttX - _ttW - pad;
  if (top < 12) top = _ttY + pad;
  _ttEl.style.transform = `translate3d(${Math.max(8, left)}px, ${Math.max(8, top)}px, 0)`;
}

function showTooltip(html, clientX, clientY) {
  if (!_ttEl) _ttEl = document.getElementById('chart-tooltip');
  if (!_ttEl) return;
  if (html !== _ttLastHtml) {
    _ttEl.innerHTML = html;
    _ttLastHtml = html;
    _ttEl.classList.remove('hidden');
    _ttW = _ttEl.offsetWidth || 165;
    _ttH = _ttEl.offsetHeight || 68;
  } else if (_ttEl.classList.contains('hidden')) {
    _ttEl.classList.remove('hidden');
  }
  _ttX = clientX;
  _ttY = clientY;
  if (!_ttRaf) _ttRaf = requestAnimationFrame(_flushTooltipPos);
}

function hideTooltip() {
  if (!_ttEl) _ttEl = document.getElementById('chart-tooltip');
  if (_ttEl) _ttEl.classList.add('hidden');
  _ttLastHtml = '';
}

function getChartThemeColors() {
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  return {
    grid: light ? 'rgba(15, 23, 42, 0.09)' : 'rgba(255, 255, 255, 0.09)',
    axis: light ? 'rgba(51, 65, 85, 0.78)' : 'rgba(203, 213, 225, 0.72)',
    guide: light ? 'rgba(99, 102, 241, 0.35)' : 'rgba(255, 255, 255, 0.25)',
    dotStroke: light ? '#ffffff' : '#0b1026',
  };
}

// ---- 1. Single-Series Smooth Area/Line Chart (Personal Progress & Sparkline) ----
function renderLineAreaChart(container, points, opts = {}) {
  if (!container) return;
  // Read layout BEFORE writing DOM to avoid write-then-read layout thrashing
  const W = Math.max(300, container.clientWidth || 680);
  const H = Math.max(150, container.clientHeight || 300);
  container.textContent = '';

  const pad = opts.compact
    ? { t: 16, r: 14, b: 26, l: 34 }
    : { t: 22, r: 22, b: 36, l: 44 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const colors = getChartThemeColors();
  const gradId = `areaGrad_${opts.compact ? 's' : 'm'}`;
  const strokeGradId = `lineGrad_${opts.compact ? 's' : 'm'}`;

  const svg = createSVGEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  const defs = createSVGEl('defs');

  const areaGrad = createSVGEl('linearGradient', { id: gradId, x1: '0', y1: '0', x2: '0', y2: '1' });
  areaGrad.appendChild(createSVGEl('stop', { offset: '0%', 'stop-color': '#6366f1', 'stop-opacity': '0.24' }));
  areaGrad.appendChild(createSVGEl('stop', { offset: '100%', 'stop-color': '#6366f1', 'stop-opacity': '0.01' }));

  const lineGrad = createSVGEl('linearGradient', { id: strokeGradId, x1: '0', y1: '0', x2: '1', y2: '0' });
  lineGrad.appendChild(createSVGEl('stop', { offset: '0%', 'stop-color': '#6366f1' }));
  lineGrad.appendChild(createSVGEl('stop', { offset: '100%', 'stop-color': '#818cf8' }));

  defs.appendChild(areaGrad);
  defs.appendChild(lineGrad);
  svg.appendChild(defs);

  const yPos = v => pad.t + innerH - (Math.max(0, Math.min(100, v)) / 100) * innerH;
  const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW;
  const xPos = i => pad.l + (points.length > 1 ? i * stepX : innerW / 2);

  // Horizontal grid lines + Y labels
  const yTicks = opts.compact ? [0, 50, 100] : [0, 25, 50, 75, 100];
  yTicks.forEach(t => {
    const y = yPos(t);
    svg.appendChild(createSVGEl('line', {
      x1: pad.l, y1: y, x2: W - pad.r, y2: y,
      stroke: colors.grid, 'stroke-width': 1,
      'stroke-dasharray': t === 75 && opts.showTarget ? '5 5' : 'none',
    }));
    const lbl = createSVGEl('text', {
      x: pad.l - 8, y: y + 4,
      'text-anchor': 'end', fill: colors.axis,
      'font-size': opts.compact ? 10 : 11, 'font-weight': 600,
    });
    lbl.textContent = `${t}%`;
    svg.appendChild(lbl);
  });

  // Target 75% glowing line
  if (opts.showTarget) {
    const ty = yPos(75);
    svg.appendChild(createSVGEl('line', {
      x1: pad.l, y1: ty, x2: W - pad.r, y2: ty,
      stroke: 'rgba(168, 85, 247, 0.55)', 'stroke-width': 1.5, 'stroke-dasharray': '6 5',
    }));
  }

  // Filter non-null points for drawing line
  const validPts = points
    .map((p, i) => ({ ...p, i, x: xPos(i), y: p.pct !== null ? yPos(p.pct) : null }))
    .filter(p => p.y !== null);

  if (validPts.length > 0) {
    const lineD = buildSmoothPath(validPts);
    const areaD = `${lineD} L ${validPts[validPts.length - 1].x.toFixed(2)} ${(pad.t + innerH).toFixed(2)} L ${validPts[0].x.toFixed(2)} ${(pad.t + innerH).toFixed(2)} Z`;

    svg.appendChild(createSVGEl('path', { d: areaD, fill: `url(#${gradId})` }));
    // Subtle indigo wash under-stroke — crisp Stripe/Linear look
    svg.appendChild(createSVGEl('path', {
      d: lineD, fill: 'none', stroke: '#6366f1',
      'stroke-width': opts.compact ? 5.5 : 7,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.12,
    }));
    svg.appendChild(createSVGEl('path', {
      d: lineD, fill: 'none', stroke: `url(#${strokeGradId})`,
      'stroke-width': opts.compact ? 2.6 : 3.2,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }));
  }

  // X Labels (smart thinning for 30-day monthly view)
  const labelStride = points.length > 16 ? 3 : points.length > 10 ? 2 : 1;
  points.forEach((p, i) => {
    if (i % labelStride !== 0 && i !== points.length - 1) return;
    const x = xPos(i);
    const txt = createSVGEl('text', {
      x, y: H - (opts.compact ? 6 : 10),
      'text-anchor': 'middle', fill: colors.axis,
      'font-size': opts.compact ? 9.5 : 11, 'font-weight': 600,
    });
    txt.textContent = p.label;
    svg.appendChild(txt);
  });

  // Visible subtle dots
  validPts.forEach(pt => {
    const c = createSVGEl('circle', {
      cx: pt.x, cy: pt.y, r: opts.compact ? 2.8 : 3.8,
      fill: '#6366f1', stroke: colors.dotStroke, 'stroke-width': 2,
    });
    svg.appendChild(c);
  });

  // Interactive hover crosshair + dot
  const guide = createSVGEl('line', {
    y1: pad.t, y2: pad.t + innerH,
    stroke: colors.guide, 'stroke-width': 1.5, 'stroke-dasharray': '4 4', opacity: 0,
  });
  const hoverDot = createSVGEl('circle', {
    r: 5.5, fill: '#6366f1', stroke: '#fff', 'stroke-width': 2.5, opacity: 0,
  });
  svg.appendChild(guide);
  svg.appendChild(hoverDot);

  // Invisible hover hit zones per point (skip redundant SVG writes inside same column!)
  let lastHoverIdx = -1;
  points.forEach((p, i) => {
    const x = xPos(i);
    const half = stepX / 2;
    const hit = createSVGEl('rect', {
      x: Math.max(pad.l, x - half),
      y: pad.t,
      width: Math.max(12, stepX),
      height: innerH,
      fill: 'transparent',
      style: 'cursor: crosshair;',
    });
    const valueStr = p.pct !== null ? `<strong style="color:#818cf8">${p.pct}%</strong>` : `<span style="opacity:.6">Upcoming</span>`;
    const detail = p.pct !== null ? `<div class="tt-row"><span>Checked boxes</span><strong>${p.checked} / ${p.total}</strong></div>` : '';
    const tipHtml = `<div class="tt-title">${p.fullLabel}</div><div class="tt-row"><span>Completion</span>${valueStr}</div>${detail}`;
    hit.addEventListener('mousemove', e => {
      if (lastHoverIdx !== i) {
        lastHoverIdx = i;
        guide.setAttribute('x1', x);
        guide.setAttribute('x2', x);
        guide.setAttribute('opacity', 1);
        if (p.pct !== null) {
          hoverDot.setAttribute('cx', x);
          hoverDot.setAttribute('cy', yPos(p.pct));
          hoverDot.setAttribute('opacity', 1);
        } else {
          hoverDot.setAttribute('opacity', 0);
        }
      }
      showTooltip(tipHtml, e.clientX, e.clientY);
    });
    hit.addEventListener('mouseleave', () => {
      lastHoverIdx = -1;
      guide.setAttribute('opacity', 0);
      hoverDot.setAttribute('opacity', 0);
      hideTooltip();
    });
    svg.appendChild(hit);
  });

  container.appendChild(svg);
}

// ---- 2. Multi-User Color-Coded Comparison Line Graph ----
function renderMultiUserChart(container, seriesList, spotlightUsername = null) {
  if (!container) return;

  if (!seriesList || seriesList.length === 0 || !seriesList[0].points.length) {
    container.innerHTML = `<div class="empty-state"><span class="empty-icon">📈</span><p class="muted">Add at least one username above to compare progress lines.</p></div>`;
    return;
  }

  // Read layout BEFORE writing DOM to avoid write-then-read layout thrashing
  const W = Math.max(320, container.clientWidth || 720);
  const H = Math.max(240, container.clientHeight || 320);
  container.textContent = '';

  const pad = { t: 24, r: 96, b: 38, l: 44 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const colors = getChartThemeColors();
  const labels = seriesList[0].points;

  const svg = createSVGEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  const yPos = v => pad.t + innerH - (Math.max(0, Math.min(100, v)) / 100) * innerH;
  const stepX = labels.length > 1 ? innerW / (labels.length - 1) : innerW;
  const xPos = i => pad.l + (labels.length > 1 ? i * stepX : innerW / 2);

  // Grid lines
  [0, 25, 50, 75, 100].forEach(t => {
    const y = yPos(t);
    svg.appendChild(createSVGEl('line', {
      x1: pad.l, y1: y, x2: W - pad.r, y2: y,
      stroke: colors.grid, 'stroke-width': 1,
    }));
    const lbl = createSVGEl('text', {
      x: pad.l - 8, y: y + 4, 'text-anchor': 'end',
      fill: colors.axis, 'font-size': 11, 'font-weight': 600,
    });
    lbl.textContent = `${t}%`;
    svg.appendChild(lbl);
  });

  // X Axis labels
  const stride = labels.length > 16 ? 3 : labels.length > 10 ? 2 : 1;
  labels.forEach((p, i) => {
    if (i % stride !== 0 && i !== labels.length - 1) return;
    const txt = createSVGEl('text', {
      x: xPos(i), y: H - 10, 'text-anchor': 'middle',
      fill: colors.axis, 'font-size': 11, 'font-weight': 600,
    });
    txt.textContent = p.label;
    svg.appendChild(txt);
  });

  // Draw each user's colored line + right-side @username label
  const endLabels = [];
  seriesList.forEach(s => {
    const isDimmed = spotlightUsername && spotlightUsername !== s.username;
    const validPts = s.points
      .map((p, i) => ({ x: xPos(i), y: p.pct !== null ? yPos(p.pct) : null, pct: p.pct }))
      .filter(p => p.y !== null);
    if (!validPts.length) return;

    const d = buildSmoothPath(validPts);
    const g = createSVGEl('g', { 'data-user-series': s.username, opacity: isDimmed ? 0.16 : 1 });
    g.appendChild(createSVGEl('path', {
      d, fill: 'none', stroke: s.color,
      'stroke-width': s.isMe ? 8 : 6.5,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      opacity: 0.16,
      'data-glow-stroke': '1',
    }));
    g.appendChild(createSVGEl('path', {
      d, fill: 'none', stroke: s.color,
      'stroke-width': s.isMe ? 3.4 : (spotlightUsername === s.username ? 3.6 : 2.5),
      'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'data-main-stroke': '1',
      'data-base-width': s.isMe ? 3.4 : 2.5,
    }));

    validPts.forEach(pt => {
      g.appendChild(createSVGEl('circle', {
        cx: pt.x, cy: pt.y, r: s.isMe ? 3.8 : 3,
        fill: s.color, stroke: colors.dotStroke, 'stroke-width': 1.5,
        opacity: 0.95,
      }));
    });
    svg.appendChild(g);

    const last = validPts[validPts.length - 1];
    endLabels.push({ username: s.username, x: last.x + 10, y: last.y, targetY: last.y, color: s.color, text: `@${s.username}`, dimmed: isDimmed });
  });

  // Collision avoidance for right-hand @username labels
  endLabels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 14) {
      endLabels[i].y = endLabels[i - 1].y + 14;
    }
  }
  endLabels.forEach(el => {
    const t = createSVGEl('text', {
      x: el.x, y: el.y + 4,
      fill: el.color, 'font-size': 11, 'font-weight': 700,
      opacity: el.dimmed ? 0.2 : 1,
      'data-user-label': el.username,
    });
    t.textContent = el.text.length > 13 ? el.text.slice(0, 12) + '…' : el.text;
    svg.appendChild(t);
  });

  // Interactive hover crosshair + multi-user tooltip
  const guide = createSVGEl('line', {
    y1: pad.t, y2: pad.t + innerH,
    stroke: colors.guide, 'stroke-width': 1.5, 'stroke-dasharray': '4 4', opacity: 0,
  });
  svg.appendChild(guide);

  const hoverDots = seriesList.map(s => {
    const dot = createSVGEl('circle', { r: 5.5, fill: s.color, stroke: '#fff', 'stroke-width': 2, opacity: 0 });
    svg.appendChild(dot);
    return dot;
  });

  // Skip redundant SVG/sort work when mouse stays inside the same column (120Hz+ mouse safe)
  let lastCmpIdx = -1;
  labels.forEach((p, i) => {
    const x = xPos(i);
    const hit = createSVGEl('rect', {
      x: Math.max(pad.l, x - stepX / 2), y: pad.t,
      width: Math.max(12, stepX), height: innerH,
      fill: 'transparent', style: 'cursor: crosshair;',
    });
    let cachedTip = '';
    hit.addEventListener('mousemove', e => {
      if (lastCmpIdx !== i) {
        lastCmpIdx = i;
        guide.setAttribute('x1', x);
        guide.setAttribute('x2', x);
        guide.setAttribute('opacity', 1);

        const rows = [];
        seriesList.forEach((s, si) => {
          const pt = s.points[i];
          if (pt && pt.pct !== null) {
            hoverDots[si].setAttribute('cx', x);
            hoverDots[si].setAttribute('cy', yPos(pt.pct));
            hoverDots[si].setAttribute('opacity', 1);
            rows.push({ username: s.username, color: s.color, pct: pt.pct, isMe: s.isMe });
          } else {
            hoverDots[si].setAttribute('opacity', 0);
          }
        });

        rows.sort((a, b) => b.pct - a.pct);
        const htmlRows = rows.length
          ? rows.map(r => `<div class="tt-row"><span class="tt-user"><i class="tt-dot" style="background:${r.color}"></i>@${r.username}${r.isMe ? ' (You)' : ''}</span><strong style="color:${r.color}">${r.pct}%</strong></div>`).join('')
          : `<div class="muted">Upcoming period</div>`;
        cachedTip = `<div class="tt-title">${p.fullLabel}</div>${htmlRows}`;
      }
      showTooltip(cachedTip, e.clientX, e.clientY);
    });
    hit.addEventListener('mouseleave', () => {
      lastCmpIdx = -1;
      guide.setAttribute('opacity', 0);
      hoverDots.forEach(d => d.setAttribute('opacity', 0));
      hideTooltip();
    });
    svg.appendChild(hit);
  });

  container.appendChild(svg);
}

// Fast in-place spotlight toggle (0.2ms, never rebuilds SVG!)
function updateMultiUserSpotlight(container, spotlightUsername) {
  if (!container) return;
  container.querySelectorAll('[data-user-series]').forEach(g => {
    const uname = g.getAttribute('data-user-series');
    const isDim = spotlightUsername && spotlightUsername !== uname;
    g.setAttribute('opacity', isDim ? 0.16 : 1);
    const main = g.querySelector('[data-main-stroke]');
    if (main) {
      const baseW = main.getAttribute('data-base-width') || '2.5';
      main.setAttribute('stroke-width', spotlightUsername === uname ? '3.8' : baseW);
    }
    const glow = g.querySelector('[data-glow-stroke]');
    if (glow) glow.setAttribute('opacity', isDim ? 0 : 0.16);
  });
  container.querySelectorAll('[data-user-label]').forEach(lbl => {
    const isDim = spotlightUsername && spotlightUsername !== lbl.getAttribute('data-user-label');
    lbl.setAttribute('opacity', isDim ? 0.2 : 1);
  });
}

// ---- 3. Interactive Donut / Pie Chart ----
function renderDonutChart(container, slices, centerBig, centerSub) {
  if (!container) return;
  container.innerHTML = '';

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total === 0) {
    container.innerHTML = `<div class="empty-state"><span class="empty-icon">🥧</span><p class="muted">No data yet — check off a few boxes!</p></div>`;
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'pie-svg-wrap';
  const svg = createSVGEl('svg', { viewBox: '0 0 200 200' });
  const cx = 100, cy = 100, r = 74, sw = 24;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const arcEls = [];
  slices.forEach(s => {
    if (s.value <= 0) return;
    const frac = s.value / total;
    const len = frac * circ;
    const gap = slices.filter(x => x.value > 0).length > 1 ? 3 : 0;
    const dash = Math.max(0, len - gap);
    const circle = createSVGEl('circle', {
      cx, cy, r, fill: 'none',
      stroke: s.color, 'stroke-width': sw,
      'stroke-dasharray': `${dash} ${circ - dash}`,
      'stroke-dashoffset': -offset,
      transform: `rotate(-90 ${cx} ${cy})`,
      style: 'cursor:pointer; transition: stroke-width 160ms ease;',
    });
    circle.addEventListener('mousemove', e => {
      circle.setAttribute('stroke-width', sw + 6);
      const pct = Math.round(frac * 100);
      showTooltip(
        `<div class="tt-title">${s.label}</div>
         <div class="tt-row"><span>Count</span><strong style="color:${s.color}">${s.value} (${pct}%)</strong></div>`,
        e.clientX, e.clientY
      );
    });
    circle.addEventListener('mouseleave', () => {
      circle.setAttribute('stroke-width', sw);
      hideTooltip();
    });
    svg.appendChild(circle);
    arcEls.push({ label: s.label, circle });
    offset += len;
  });

  const center = document.createElement('div');
  center.className = 'pie-center-label';
  center.innerHTML = `<strong>${centerBig}</strong><span>${centerSub}</span>`;
  wrap.appendChild(svg);
  wrap.appendChild(center);

  const legend = document.createElement('div');
  legend.className = 'pie-legend';
  slices.forEach(s => {
    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
    const row = document.createElement('div');
    row.className = 'pie-legend-row';
    row.innerHTML = `
      <span class="pie-leg-left">
        <i class="pie-leg-dot" style="background:${s.color}; box-shadow:0 0 8px ${s.color}99"></i>
        <span>${s.label}</span>
      </span>
      <span class="pie-leg-right">${s.value} · ${pct}%</span>
    `;
    row.addEventListener('mouseenter', () => {
      const target = arcEls.find(a => a.label === s.label);
      if (target) target.circle.setAttribute('stroke-width', sw + 6);
    });
    row.addEventListener('mouseleave', () => {
      const target = arcEls.find(a => a.label === s.label);
      if (target) target.circle.setAttribute('stroke-width', sw);
    });
    legend.appendChild(row);
  });

  container.appendChild(wrap);
  container.appendChild(legend);
}
