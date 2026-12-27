// Paw Pointer の猫エンジン。
// 入力(マウスの位置・クリックなど)を受け取り、状態を決め、骨格から猫を描く命令を作る。
// 画面には直接描かず、数値の配列(buf)に命令を並べて返す。Mac版とブラウザ版で同じファイルを使う。
//
// 座標: xは右、yは下が正。猫の絵は「右向き・地面がy=0・体長およそ100」で作り、最後に大きさと向きを掛ける。
// 描画命令: 0=パス開始 / 1 x y=移動 / 2 x y=線 / 4=閉じる / 5 r g b a=塗り / 6 幅 r g b a=線を引く
var Neko = (function () {
  'use strict';
  const PI = Math.PI, TAU = PI * 2;
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max;
  const clamp = (v, a, b) => max(a, min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // 本物のポインタ位置が、猫から見てどこにあるか(前足が届く少し前)
  const HOT = { x: 52, y: -50 };

  const COATS = {
    black:  { body: '18181c', far: '303038', line: 'ffffff', eye: 'ffd21f', stripe: null, shade: '3f3f4a' },
    orange: { body: 'ee9440', far: 'd57b2a', line: 'ffffff', eye: 'fff27a', stripe: 'c4631c', pxEye: '4a2a12', shade: 'c4631c' },
    gray:   { body: '8b919b', far: '747a85', line: 'ffffff', eye: 'ffe04a', stripe: '666c77', shade: '666c77' },
    white:  { body: 'fafafa', far: 'dedee2', line: '3a3a40', eye: 'ffc91f', stripe: null, pxEye: '3a3a40', shade: 'c2c2cc' }
  };
  const rgb = h => [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) / 255);

  const opts = { coat: 'black', scale: 0.7, mode: 'replace', dot: true, bones: false, sleepAfter: 30, rollYarn: true, style: 'pixel' };

  // ---------------------------------------------------------------- 描画命令
  const buf = new Float64Array(24000);
  let n = 0;
  let M = [1, 0, 0, 1, 0, 0], unit = 1; // M: 変換行列, unit: 線の太さの倍率
  const room = k => n + k < buf.length;

  const cellOf = s => max(2, Math.round(3 * s));
  let px = false, cp = 2, G = 0, grid = new Uint8Array(0), mask = new Uint8Array(0), pal = [], palKey = {}, subs = [];
  function pxStart(half, s) {
    cp = cellOf(s); G = 2 * min(120, Math.ceil(half / cp));
    if (grid.length < G * G) { grid = new Uint8Array(G * G); mask = new Uint8Array(G * G); }
    grid.fill(0, 0, G * G); pal = []; palKey = {}; subs = []; px = true;
  }
  function ink(c, a) {
    a = a === undefined ? 1 : Math.round(clamp(a, 0, 1) * 4) / 4;
    if (a <= 0) return 0;
    const key = c + a;
    if (!palKey[key]) { pal.push([c, a]); palKey[key] = pal.length; }
    return palKey[key];
  }
  function dab(i, j, v) { if (v && i >= 0 && i < G && j >= 0 && j < G) grid[j * G + i] = v; }
  function scan(p, t, v) {
    let y0 = Infinity, y1 = -Infinity, sx = 0, sy = 0, done = 0;
    for (const q of p) { y0 = min(y0, q[1]); y1 = max(y1, q[1]); sx += q[0]; sy += q[1]; }
    for (let j = max(0, Math.ceil(y0 - 0.5)); j <= min(G - 1, Math.floor(y1 - 0.5)); j++) {
      const y = j + 0.5, xs = [];
      for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
        const a = p[i], b = p[k];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let m = 0; m + 1 < xs.length; m += 2) {
        for (let i = max(0, Math.ceil(xs[m] - 0.5)); i <= min(G - 1, Math.floor(xs[m + 1] - 0.5)); i++) { t[j * G + i] = v; done++; }
      }
    }
    if (!done) { const i = Math.floor(sx / p.length), j = Math.floor(sy / p.length); if (i >= 0 && i < G && j >= 0 && j < G) t[j * G + i] = v; }
  }
  function seg(a, b, v) {
    let x0 = Math.floor(a[0]), y0 = Math.floor(a[1]);
    const x1 = Math.floor(b[0]), y1 = Math.floor(b[1]), dx = abs(x1 - x0), dy = -abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    for (let e = dx + dy, k = 0; k < 600; k++) {
      dab(x0, y0, v);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  function pxStroke(v) {
    let closed = false;
    for (const sp of subs) {
      if (sp.closed) { if (!closed) { mask.fill(0, 0, G * G); closed = true; } scan(sp.p, mask, 1); }
      else for (let i = 0; i + 1 < sp.p.length; i++) seg(sp.p[i], sp.p[i + 1], v);
    }
    if (!closed) return;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (mask[j * G + i]) { dab(i, j, v); dab(i - 1, j, v); dab(i + 1, j, v); dab(i, j - 1, v); dab(i, j + 1, v); }
  }
  function pxInset(fillV, edgeV, keepV) {
    mask.fill(0, 0, G * G);
    for (const sp of subs) if (sp.closed) scan(sp.p, mask, 1);
    const edge = k => { if (!mask[k] && grid[k] && grid[k] !== keepV) grid[k] = edgeV; };
    for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) if (mask[j * G + i]) { edge(j * G + i - 1); edge(j * G + i + 1); edge(j * G + i - G); edge(j * G + i + G); }
    for (let k = 0; k < G * G; k++) if (mask[k] && grid[k] !== keepV) grid[k] = fillV;
  }
  function block(q, w, h) {
    return [Math.round((M[0] * q[0] + M[2] * q[1] + M[4]) / cp + G / 2 - w / 2), Math.round((M[1] * q[0] + M[3] * q[1] + M[5]) / cp + G / 2 - h / 2)];
  }
  function stamp(q, w, h, c, a) {
    const o = block(q, w, h), v = ink(c, a);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dab(o[0] + i, o[1] + j, v);
  }
  function pxFlush() {
    px = false;
    const rects = pal.map(() => []);
    let prev = new Map();
    for (let j = 0; j < G; j++) {
      const cur = new Map();
      for (let i = 0; i < G;) {
        const v = grid[j * G + i];
        if (!v) { i++; continue; }
        let e = i + 1;
        while (e < G && grid[j * G + e] === v) e++;
        const key = (v * 256 + i) * 256 + e;
        let r = prev.get(key);
        if (r) r[3]++; else { r = [i, j, e - i, 1]; rects[v - 1].push(r); }
        cur.set(key, r); i = e;
      }
      prev = cur;
    }
    rects.forEach((list, k) => {
      if (!list.length || !room(list.length * 13 + 6)) return;
      buf[n++] = 0;
      for (const r of list) {
        const x0 = (r[0] - G / 2) * cp, y0 = (r[1] - G / 2) * cp, x1 = x0 + r[2] * cp, y1 = y0 + r[3] * cp;
        buf[n++] = 1; buf[n++] = x0; buf[n++] = y0; buf[n++] = 2; buf[n++] = x1; buf[n++] = y0;
        buf[n++] = 2; buf[n++] = x1; buf[n++] = y1; buf[n++] = 2; buf[n++] = x0; buf[n++] = y1; buf[n++] = 4;
      }
      const q = rgb(pal[k][0]);
      buf[n++] = 5; buf[n++] = q[0]; buf[n++] = q[1]; buf[n++] = q[2]; buf[n++] = pal[k][1];
    });
  }

  function begin() { if (px) { subs = []; return; } if (room(1)) buf[n++] = 0; }
  function pt(op, x, y) {
    const X = M[0] * x + M[2] * y + M[4], Y = M[1] * x + M[3] * y + M[5];
    if (px) {
      const q = [X / cp + G / 2, Y / cp + G / 2];
      if (op === 1) subs.push({ p: [q], closed: false }); else if (subs.length) subs[subs.length - 1].p.push(q);
      return;
    }
    if (!room(3)) return;
    buf[n++] = op; buf[n++] = X; buf[n++] = Y;
  }
  function close() { if (px) { if (subs.length) subs[subs.length - 1].closed = true; return; } if (room(1)) buf[n++] = 4; }
  function fill(c, a) {
    if (px) { const v = ink(c, a); if (v) for (const sp of subs) if (sp.closed) scan(sp.p, grid, v); return; }
    if (!room(5)) return; const q = rgb(c); buf[n++] = 5; buf[n++] = q[0]; buf[n++] = q[1]; buf[n++] = q[2]; buf[n++] = a === undefined ? 1 : a;
  }
  function stroke(w, c, a) {
    if (px) { const v = ink(c, a); if (v) pxStroke(v); return; }
    if (!room(6)) return; const q = rgb(c); buf[n++] = 6; buf[n++] = w * unit; buf[n++] = q[0]; buf[n++] = q[1]; buf[n++] = q[2]; buf[n++] = a === undefined ? 1 : a;
  }
  // 回る向きをそろえて多角形を足す(重なっても穴が空かないように)
  function poly(p) {
    let s = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
    if (s < 0) p = p.slice().reverse();
    p.forEach((q, i) => pt(i ? 2 : 1, q[0], q[1]));
    close();
  }
  function line(p) { p.forEach((q, i) => pt(i ? 2 : 1, q[0], q[1])); }
  function oval(x, y, rx, ry, rot) {
    const p = [], c = cos(rot || 0), s = sin(rot || 0);
    for (let i = 0; i < 22; i++) { const a = i / 22 * TAU, u = cos(a) * rx, v = sin(a) * ry; p.push([x + u * c - v * s, y + u * s + v * c]); }
    poly(p);
  }
  // 太さの違う2つの円をなめらかにつないだ形(手足や胴の1節)
  function limb(a, ra, b, rb) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (d <= abs(ra - rb) + 0.01) { const big = ra > rb; oval(big ? a[0] : b[0], big ? a[1] : b[1], max(ra, rb), max(ra, rb)); return; }
    const th = Math.atan2(dy, dx), al = Math.acos(clamp((ra - rb) / d, -1, 1)), p = [];
    for (let i = 0; i <= 9; i++) { const g = th + al + (TAU - 2 * al) * i / 9; p.push([a[0] + cos(g) * ra, a[1] + sin(g) * ra]); }
    for (let i = 0; i <= 9; i++) { const g = th - al + 2 * al * i / 9; p.push([b[0] + cos(g) * rb, b[1] + sin(g) * rb]); }
    poly(p);
  }

  // ---------------------------------------------------------------- ポーズ
  // h=腰 c=胸 d=頭(胸から) hr=頭の傾き / nf,ff,nb,fb=手前前足,奥前足,手前後足,奥後足 / ta,tc,tw=しっぽの角度,巻き,揺れ / kf,kh=前足と後足の関節が曲がる向き / arm=前足の伸び
  const STAND = { hx: -22, hy: -30, cx: 16, cy: -31, dx: 15, dy: -17, hr: 0, nfx: 17, nfy: 0, ffx: 24, ffy: 0, nbx: -25, nby: 0, fbx: -17, fby: 0,
    ta: 0.7, tc: 0.18, tw: 0, eye: 1, mouth: 0, rot: 0, oy: 0, kf: 1, kh: 1, arm: 1 };
  const SIT = { hx: -13, hy: -14, cx: 6, cy: -33, dx: 9, dy: -18, nfx: 9, ffx: 15, nbx: 1, fbx: 6, ta: -0.8, tc: 0.17, kh: -0.8 };
  const LIE = { hx: -20, hy: -12, cx: 12, cy: -13, dx: 15, dy: -14, nfx: 30, ffx: 36, nfy: -1, ffy: -1, nbx: -5, fbx: 0, ta: -0.6, tc: 0.14, kf: -0.4, kh: -0.6 };
  const CURL = { hx: -14, hy: -13, cx: 8, cy: -13, dx: 14, dy: 1, hr: 0.18, nfx: 16, ffx: 20, nfy: -1, ffy: -1, nbx: 2, fbx: 6, ta: -0.75, tc: -0.45, eye: 0, kf: -0.4, kh: -0.6 };
  const mix = (...a) => Object.assign({}, STAND, ...a);

  // ループする動きの1周の秒数。1回きりの動きはその長さ
  const TIME = { idle: 4, walk: 1, run: 1, sit: 4, load: 1.6, lie: 4, sleep: 4, wake: 0.5, left: 0.3, right: 0.3, both: 0.4,
    spin: 2.3, sway: 0.6, stretch: 2, meow: 0.8, roll: 2.4, groom: 2.4, scroll: 1, carry: 1 };
  const ONCE = { wake: 1, left: 1, right: 1, both: 1, spin: 1, stretch: 1, meow: 1, roll: 1, groom: 1 };

  // name と時刻 t から目標のポーズを返す。ph は足運びの位相、dir は向き(右=1)
  function pose(name, t, ph, dir) {
    const w = sin(t * TAU / 4), u = clamp(t / TIME[name], 0, 1);
    let p, k, a;
    switch (name) {
      case 'walk': case 'carry':
        p = mix({ oy: -abs(sin(ph)) * 1.2, dy: -17 + sin(ph * 2), ta: 0.9, tc: 0.12, tw: sin(ph) * 0.12 });
        [['nb', 0], ['nf', PI / 2], ['fb', PI], ['ff', PI * 1.5]].forEach(q => {
          p[q[0] + 'x'] = (q[0][1] === 'f' ? 19 : -21) + 9 * sin(ph + q[1]);
          p[q[0] + 'y'] = -7 * max(0, cos(ph + q[1]));
        });
        return p;
      case 'run':
        k = sin(ph);
        p = mix({ hx: -23 - k * 4, cx: 18 + k * 4, hy: -28 + k * 2, cy: -29 - k * 3, dx: 18, dy: -11, hr: 0.05, ta: 0.15, tc: 0.05, tw: k * 0.08, oy: -5 * max(0, cos(ph)) });
        [['nb', 0], ['fb', 0.5], ['nf', PI], ['ff', PI + 0.5]].forEach(q => {
          p[q[0] + 'x'] = (q[0][1] === 'f' ? 22 : -20) + 18 * sin(ph + q[1]);
          p[q[0] + 'y'] = -10 * max(0, cos(ph + q[1]));
        });
        return p;
      case 'sit': return mix(SIT, { dy: -18 + w * 0.6, tw: w * 0.12, eye: (t % 4) > 3.82 ? 0 : 1 });
      case 'load':
        k = max(0, sin(t * TAU / 0.8));
        return mix(SIT, { nfx: 13 + k * 5, nfy: -8 * k, hr: 0.06, ta: 0.3 + 0.5 * sin(t * TAU / 1.6), tc: 0.15 });
      case 'lie': return mix(LIE, { dy: -14 + w * 0.7, eye: 0.55 + 0.1 * w, tw: w * 0.15 });
      case 'sleep': return mix(CURL, { hy: -13 - w * 0.9, cy: -13 - w * 0.6, dy: 1 + w * 0.6 });
      case 'wake': k = sin(PI * u); return mix({ hy: -30 - 4 * k, cy: -32 - 7 * k, oy: -7 * k, dy: -19, ta: 1.2, eye: 1.2 });
      case 'left': case 'right': case 'both': {
        // 右向きのときは手前が右前足、左向きのときは手前が左前足
        const near = name === 'both' || (name === 'right') === (dir >= 0), far = name === 'both' || !near;
        k = sin(PI * Math.pow(u, 0.7));
        const lean = opts.style === 'pixel';
        p = mix({ cx: 16 + (lean ? 1 : 5) * k, cy: -31 - (name === 'both' ? 11 : 4) * k, dx: 15 - (lean ? 11 : 7) * k, dy: -17 - (lean ? 4 : 2) * k, hr: (lean ? -0.12 : 0.08) * k, ta: 1, tw: 0.2 * k, arm: 1 + (lean ? 0.12 : 0.3) * k });
        const reach = [lerp(20, 49, k), -50 * sin(PI / 2 * min(1, k * 1.15))];
        if (near) { p.nfx = reach[0]; p.nfy = reach[1]; }
        if (far) { p.ffx = reach[0] + (name === 'both' ? 4 : 0); p.ffy = reach[1] + (name === 'both' ? 5 : 0); }
        return p;
      }
      case 'scroll':
        k = sin(ph);
        return mix({ hx: -4, hy: -25 + k * 1.5, cx: 9, cy: -52 + k * 1.5, dx: 9, dy: -16, hr: -0.12, nfx: 34, nfy: -58 + k * 13, ffx: 37, ffy: -58 - k * 13,
          nbx: -5, fbx: 4, ta: -0.1, tc: 0.12, tw: k * 0.15 });
      case 'sway':
        a = sin(t * TAU / 0.6);
        return mix({ rot: a * 0.13, eye: 0, hr: -a * 0.12, ta: 1.1, tw: -a * 0.25 });
      case 'spin': {
        // くるくる回って、あおむけに倒れて、起き上がる
        const r = t < 0.7 ? 3 * PI * (1 - Math.pow(1 - t / 0.7, 2)) : t < 1.75 ? 3 * PI : lerp(3 * PI, 4 * PI, ease((t - 1.75) / 0.45));
        const down = ease((t - 0.45) / 0.25) * (1 - ease((t - 1.75) / 0.4)), g = sin(t * 13) * 2.5 * down;
        return mix({ rot: r, dy: lerp(-17, -6, down), dx: 17, oy: -9 * down, eye: -1, hr: 0.2 * sin(t * 9) * down, ta: 0.3, tc: 0.1,
          nfx: 20 + g, nfy: -4 * down, ffx: 29 - g, ffy: -5 * down, nbx: -28 - g, nby: -4 * down, fbx: -19 + g, fby: -5 * down });
      }
      case 'roll': {
        const r = t < 0.6 ? PI * ease(t / 0.6) : t < 1.8 ? PI + 0.13 * sin((t - 0.6) * TAU / 0.6) : lerp(PI, TAU, ease((t - 1.8) / 0.6));
        const down = ease(t / 0.4) * (1 - ease((t - 1.9) / 0.5)), g = sin(t * 9) * 4;
        return mix({ rot: r, dx: 17, dy: lerp(-17, -5, down), oy: -8 * down, eye: 0, ta: 0.4, tw: 0.2 * sin(t * 5),
          nfx: 20 + g, nfy: -9 * down, ffx: 27 - g, ffy: -9 * down, nbx: -26 - g, nby: -9 * down, fbx: -18 + g, fby: -9 * down });
      }
      case 'stretch':
        k = ease(u / 0.3) * (1 - ease((u - 0.72) / 0.28));
        return mix({ hx: -22 - 3 * k, hy: -30 - 5 * k, cx: 16 - 2 * k, cy: lerp(-31, -13, k), dx: 15 + 2 * k, dy: lerp(-17, -9, k), nfx: 17 + 21 * k, ffx: 24 + 21 * k,
          eye: k > 0.4 ? 0 : 1, hr: -0.15 * k, ta: 0.7 + 0.7 * k, tc: 0.18, kf: 1 - 1.3 * k });
      case 'meow':
        k = sin(PI * Math.pow(u, 0.6));
        return mix({ hr: -0.28 * k, dy: -17 - 3 * k, mouth: k, ta: 1.1, tw: 0.15 * k, eye: k > 0.5 ? 0 : 1 });
      case 'groom':
        k = ease(u / 0.15) * (1 - ease((u - 0.85) / 0.15)); a = sin(t * TAU / 0.5);
        return mix(SIT, { nfx: lerp(9, 25, k), nfy: k * (-44 + a * 5), hr: k * (0.22 + a * 0.08), eye: k > 0.5 ? 0 : 1, dy: -17 });
      default: // idle
        return mix({ dy: -17 + w * 0.6, cy: -31 - w * 0.4, tw: w * 0.18, eye: (t % 4) > 3.82 ? 0 : 1 });
    }
  }

  // ---------------------------------------------------------------- 骨格 → 絵
  // 付け根aから足先bへ、長さL1,L2の2本の骨を曲げて届かせる
  function ik(a, b, L1, L2, bend) {
    let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 0.01;
    const r = clamp(d, abs(L1 - L2) + 0.5, L1 + L2 - 0.3);
    if (r < d) { b = [a[0] + dx / d * r, a[1] + dy / d * r]; }
    const th = Math.atan2(dy, dx), al = Math.acos(clamp((L1 * L1 + r * r - L2 * L2) / (2 * L1 * r), -1, 1)) * bend;
    return [a, [a[0] + cos(th + al) * L1, a[1] + sin(th + al) * L1], b];
  }
  function bones(p) {
    const H = [p.hx, p.hy], C = [p.cx, p.cy], D = [p.cx + p.dx, p.cy + p.dy];
    const tail = [[p.hx - 8, p.hy - 3]];
    let a = p.ta;
    for (let i = 0; i < 6; i++) {
      const q = tail[i];
      tail.push([q[0] - cos(a) * 8, min(-3, q[1] - sin(a) * 8)]);
      a += p.tc + p.tw * (i + 1) / 3;
    }
    return { H, C, D, tail,
      nf: ik([C[0] + 1, C[1] + 4], [p.nfx, p.nfy - 3], 16 * p.arm, 17 * p.arm, p.kf), ff: ik([C[0] + 3, C[1] + 4], [p.ffx, p.ffy - 3], 16 * p.arm, 17 * p.arm, p.kf),
      nb: ik([H[0] - 1, H[1] + 3], [p.nbx, p.nby - 3], 15, 16, p.kh), fb: ik([H[0] + 2, H[1] + 3], [p.fbx, p.fby - 3], 15, 16, p.kh) };
  }
  function leg(q, r) { limb(q[0], r, q[1], 4.6); limb(q[1], 4.6, q[2], 3.6); oval(q[2][0] + 1.6, q[2][1] + 0.2, 5, 3.4); }
  function head(D, hr) {
    const c = cos(hr), s = sin(hr), at = (x, y) => [D[0] + x * c - y * s, D[1] + x * s + y * c];
    return at;
  }
  const EAR1 = [[-12, -3], [-11.5, -15], [-10, -17.5], [-8, -17], [1, -9]], EAR2 = [[3, -9], [10, -17], [12, -17.5], [13.2, -15], [13, -2]];
  function headShape(at, D, hr) { oval(D[0], D[1], 14.5, 12.5, hr); poly(EAR1.map(q => at(q[0], q[1]))); poly(EAR2.map(q => at(q[0], q[1]))); }
  function yarn(x, y, r, turn, alpha) {
    begin(); oval(x, y, r, r); stroke(4, 'ffffff', alpha); fill('e4567b', alpha);
    if (px) { stamp([x - r * 0.3, y - r * 0.3], 1, 1, 'ffc2d1', alpha); return; }
    begin();
    for (let j = -1; j <= 1; j++) { const p = []; for (let i = 0; i <= 8; i++) { const g = -1 + i / 4, a = turn, u = g * r * 0.8, v = j * r * 0.42 + (1 - g * g) * r * 0.25; p.push([x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a)]); } line(p); }
    stroke(1.2, 'ffc2d1', alpha);
  }

  function drawCat(p, ex) {
    const c = COATS[opts.coat] || COATS.black, b = bones(p), at = head(b.D, p.hr);
    const tailR = i => 4.2 - i * 0.22;
    const tail = () => { for (let i = 0; i < 6; i++) limb(b.tail[i], tailR(i), b.tail[i + 1], tailR(i + 1)); };
    const mid = [(p.hx + p.cx) / 2, (p.hy + p.cy) / 2 + 1];
    const body = () => { limb(b.H, 12.5, mid, 11.5); limb(mid, 11.5, b.C, 11.5); limb(b.C, 10.5, b.D, 8.5); };
    // 白フチ: 全部の部品をまとめて太い線で囲み、上から塗る
    begin(); tail(); body(); leg(b.ff, 7); leg(b.fb, 9); leg(b.nf, 7.5); leg(b.nb, 10); headShape(at, b.D, p.hr); stroke(6, c.line);
    begin(); leg(b.ff, 7); leg(b.fb, 9); fill(c.far);
    begin(); tail(); body(); leg(b.nf, 7.5); leg(b.nb, 10); fill(c.body);
    if (c.stripe) {
      const ax = Math.atan2(p.cy - p.hy, p.cx - p.hx), nx = sin(ax), ny = -cos(ax);
      begin();
      [0.12, 0.38, 0.64].forEach(k => { const x = lerp(p.hx, p.cx, k), y = lerp(p.hy, p.cy, k); line([[x + nx * 11, y + ny * 11], [x + nx * 3 - 1.5, y + ny * 3]]); });
      [2, 4].forEach(i => { const q = b.tail[i], r = b.tail[i + 1], d = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, m = tailR(i) - 0.8; const vx = -(r[1] - q[1]) / d * m, vy = (r[0] - q[0]) / d * m; line([[q[0] - vx, q[1] - vy], [q[0] + vx, q[1] + vy]]); });
      stroke(2.8, c.stripe);
    }
    // 首輪と鈴
    const dx = b.D[0] - b.C[0], dy = b.D[1] - b.C[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const kx = b.C[0] + dx * 0.4, ky = b.C[1] + dy * 0.4;
    begin(); line([[kx + uy * 8.5, ky - ux * 8.5], [kx + ux * 1.5, ky + uy * 1.5], [kx - uy * 8.5, ky + ux * 8.5]]); stroke(3.8, 'e23b3b');
    const bell = [kx - uy * 9 - ux, ky + ux * 9 - uy];
    if (!px) { begin(); oval(bell[0], bell[1], 2.9, 2.9); fill('ffc928'); }
    begin(); headShape(at, b.D, p.hr); fill(c.body);
    if (c.stripe) { begin(); [[-1, 0], [3, 0], [7, 0]].forEach(q => line([at(q[0], -11), at(q[0] * 0.7 + 1, -6.5)])); stroke(2, c.stripe); }
    if (px) pxFace(p, c, at, bell); else smoothFace(p, c, at);
    // 前足を上げているときは、顔に隠れないように前足をもう一度重ねる
    const over = (q, y, col) => {
      if (y >= -20) return;
      begin();
      if (px) { limb(q[1], 4.6, q[2], 3.6); oval(q[2][0] + 1.6, q[2][1] + 0.2, 5, 3.4); pxInset(ink(col), ink(c.shade), ink(c.line)); stamp([q[2][0] + 1.6, q[2][1] + 0.2], 1, 1, 'f08a9b'); }
      else { limb(q[1], 4.6, q[2], 3.8); oval(q[2][0] + 1.6, q[2][1] + 0.2, 5.4, 4.2); stroke(3, c.line); fill(col); }
    };
    over(b.ff, p.ffy, c.far); over(b.nf, p.nfy, c.body);
    if (ex && ex.carry > 0.05) { const m = at(10, 14); yarn(m[0], m[1], 8.5 * ex.carry, ex.turn || 0, 1); }
    return b;
  }
  function smoothFace(p, c, at) {
    const e1 = at(-3.5, -0.5), e2 = at(7.5, -0.5);
    if (p.eye < -0.5) {
      begin(); [[-3.5, 1], [7.5, 1]].forEach(q => { line([at(q[0] - 2.6, -3), at(q[0] + 2.6, 2.2)]); line([at(q[0] + 2.6, -3), at(q[0] - 2.6, 2.2)]); }); stroke(1.8, c.eye);
    } else if (p.eye < 0.25) {
      begin(); [-3.5, 7.5].forEach(x => line([at(x - 3, -0.6), at(x - 1.4, 0.9), at(x + 1.4, 0.9), at(x + 3, -0.6)])); stroke(1.8, c.body === 'fafafa' ? '3a3a40' : c.eye);
    } else {
      const o = min(1.15, p.eye);
      if (opts.coat === 'white' || opts.coat === 'orange') { begin(); oval(e1[0], e1[1], 4.7, 4.7 * o, p.hr); oval(e2[0], e2[1], 4.7, 4.7 * o, p.hr); fill('5a3a20'); }
      begin(); oval(e1[0], e1[1], 3.9, 3.9 * o, p.hr); oval(e2[0], e2[1], 3.9, 3.9 * o, p.hr); fill(c.eye);
      const l1 = at(-2.7, -0.3), l2 = at(8.3, -0.3);
      begin(); oval(l1[0], l1[1], 1.5, 2.7 * o, p.hr); oval(l2[0], l2[1], 1.5, 2.7 * o, p.hr); fill('141416');
    }
    if (p.mouth > 0.1) { const m = at(2.6, 7); begin(); oval(m[0], m[1], 3, 3.8 * p.mouth, p.hr); fill('c8324a'); }
    const ns = at(2.6, 4); begin(); oval(ns[0], ns[1], 1.7, 1.2, p.hr); fill('f08a9b');
  }
  function pxFace(p, c, at, bell) {
    const eye = c.pxEye || c.eye, flip = Math.floor(S.clock * 6) % 2;
    stamp(bell, 1, 1, 'ffc928');
    stamp(at(-7.6, -11.5), 1, 1, 'f08a9b'); stamp(at(8.6, -11.5), 1, 1, 'f08a9b');
    const ns = block(at(2.6, 4.6), 1, 1);
    dab(ns[0], ns[1], ink('f08a9b'));
    if (p.mouth > 0.3) { dab(ns[0], ns[1] + 1, ink('c8324a')); if (p.mouth > 0.75) dab(ns[0], ns[1] + 2, ink('c8324a')); }
    const drowsy = p.eye >= 0.25 && p.eye < 0.7 && S.clock % 4 > 3.4;
    [-3.5, 7.5].forEach((x, k) => {
      if (p.eye < -0.5) { if ((flip + k) % 2) stamp(at(x, -0.5), 2, 1, eye); else stamp(at(x, -0.5), 1, 2, eye); }
      else if (p.eye < 0.25 || drowsy) stamp(at(x, 1), 2, 1, eye);
      else stamp(at(x, -0.5), 1, 2, eye);
    });
  }
  function drawBones(b) {
    const chains = [[b.H, b.C, b.D], b.tail, b.nf, b.ff, b.nb, b.fb];
    begin(); chains.forEach(line); stroke(3.4, '141416', 0.55);
    begin(); chains.forEach(line); stroke(1.6, '35c9ff');
    begin(); chains.forEach(q => q.forEach(j => oval(j[0], j[1], 2.3, 2.3))); fill('ff5a36');
  }

  // 文字は線で書く(MEOW! と Z)
  const GLYPH = { M: [[[0, 10], [0, 0], [4, 6], [8, 0], [8, 10]]], E: [[[6, 0], [0, 0], [0, 10], [6, 10]], [[0, 5], [5, 5]]],
    O: [[[3, 0], [6, 0], [8.5, 3], [8.5, 7], [6, 10], [3, 10], [0.5, 7], [0.5, 3], [3, 0]]], W: [[[0, 0], [2, 10], [5, 4], [8, 10], [10, 0]]],
    '!': [[[1, 0], [1, 6]], [[1, 9.4], [1, 10]]], Z: [[[0, 0], [7, 0], [0, 10], [7, 10]]] };
  const WIDE = { M: 11, E: 9, O: 11.5, W: 13, '!': 4, Z: 9 };
  const FONT = { M: ['10001', '11011', '10101', '10001', '10001'], E: ['1111', '1000', '1110', '1000', '1111'], O: ['0110', '1001', '1001', '1001', '0110'],
    W: ['10001', '10001', '10101', '11011', '10001'], '!': ['1', '1', '1', '0', '1'], Z: ['1111', '0010', '0100', '1000', '1111'] };
  function pxText(s, x, y, a, col) {
    if (a < 0.5) return;
    let w = -1; for (const ch of s) w += FONT[ch][0].length + 1;
    const o = block([x, y], 0, 0), cells = [];
    let i0 = o[0] - Math.round(w / 2);
    for (const ch of s) {
      FONT[ch].forEach((row, r) => { for (let k = 0; k < row.length; k++) if (row[k] === '1') cells.push([i0 + k, o[1] + r]); });
      i0 += FONT[ch][0].length + 1;
    }
    const edge = ink('ffffff'), body = ink(col || '18181c');
    cells.forEach(q => { for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) dab(q[0] + di, q[1] + dj, edge); });
    cells.forEach(q => dab(q[0], q[1], body));
  }
  function text(s, x, y, k, a, col) {
    if (px) { pxText(s, x, y, a, col); return; }
    let w = 0; for (const ch of s) w += WIDE[ch];
    begin(); let cx = x - w * k / 2;
    for (const ch of s) { GLYPH[ch].forEach(g => line(g.map(q => [cx + q[0] * k, y + q[1] * k]))); cx += WIDE[ch] * k; }
    stroke(6.5 * Math.sqrt(k), 'ffffff', a); stroke(2.6 * Math.sqrt(k), col || '18181c', a);
  }

  // ---------------------------------------------------------------- 状態
  const S = {
    name: 'idle', t: 0, ph: 0, dir: -1, face: -1, pitch: 0, still: 0, vx: 0, vy: 0, speed: 0,
    x: 0, y: 0, px: 0, py: 0, ready: false, act: null, force: null, cur: mix(), loading: false,
    down: false, pressed: false, dragged: 0, carry: 0, carrying: false, turn: 0, ball: null, scroll: 0, meow: 0, sound: 0, fx: 0,
    ext: 0, sgn: 0, lastX: 0, rev: [], clock: 0, nextIdle: 7, swayUntil: 0, moving: false
  };
  function act(name) {
    if (S.act && S.act.name === 'spin' && name !== 'spin') return;
    S.act = { name, t: 0 };
  }
  function meow() { if (S.meow > 0.3) return; S.meow = TIME.meow; S.sound = 1; }

  // host からの入力
  function input(type, v) {
    if (type === 'up' && !S.down) return;
    if (type === 'reset') {
      held.n = 0;
      Object.assign(S, { down: false, dragged: 0, carrying: false, carry: 0, ball: null, act: null, force: null, scroll: 0, meow: 0, sound: 0, swayUntil: 0, rev: [], vx: 0, vy: 0 });
      return;
    }
    if (type !== 'loading' && type !== 'volume') { S.still = 0; if (S.name === 'sleep') act('wake'); }
    if (type === 'down') { act(v === 0 ? 'left' : v === 1 ? 'right' : 'both'); if (v === 0) { S.down = true; S.dragged = 0; S.pressed = true; } }
    else if (type === 'drag') { S.down = true; }
    else if (type === 'up') {
      const s = opts.scale, limit = 290 * s;
      if (S.carrying && opts.rollYarn) S.ball = { x: S.x + S.face * -8 * s, y: S.y + 6 * s, vx: clamp(S.dir * 170 + S.vx * 0.3, -limit, limit), t: 0 };
      S.down = false; S.carrying = false;
    }
    else if (type === 'scroll') { S.scroll = 0.35; S.ph += clamp(v, -30, 30) * 0.07; }
    else if (type === 'volume') { S.still = min(S.still, 1); meow(); }
    else if (type === 'loading') S.loading = !!v;
  }
  // 動きを名前で指定して試す(デモとメニュー用)
  function play(name, sec) {
    if (!TIME[name]) return;
    S.force = null; S.act = null; S.swayUntil = 0;
    if (name === 'meow') { S.still = min(S.still, 1); S.meow = 0; meow(); }
    else if (ONCE[name]) act(name);
    else S.force = { name, left: sec || 3 };
  }

  const reach = () => Math.ceil(155 * opts.scale);
  function ballView() {
    const o = S.ball, s = opts.scale, x = o.x - S.x, y = o.y - S.y + 40 * s * min(1, o.t * 5);
    const room = reach() - 14 * s - 3 - max(abs(x), abs(y));
    return { x, y, alpha: min(1, (1.3 - o.t) * 2.5, room / (24 * s)) };
  }

  function shake(dx) {
    // 左右の往復を数えて「揺さぶり」を見分ける
    const s = dx > 0.5 ? 1 : dx < -0.5 ? -1 : 0;
    if (s && s !== S.sgn) {
      const travel = abs(S.lastX - S.ext);
      if (S.sgn && travel > 18) S.rev.push({ t: S.clock, d: travel });
      S.ext = S.lastX; S.sgn = s;
    }
    S.lastX += dx;
    S.rev = S.rev.filter(r => S.clock - r.t < 0.8);
    if (S.rev.length < 4) return;
    const rate = S.rev.reduce((a, r) => a + r.d, 0) / max(0.15, S.clock - S.rev[0].t);
    if (rate > 1900 && S.rev.length >= 5) { act('spin'); S.swayUntil = 0; S.rev = []; }
    else S.swayUntil = S.clock + 0.45;
  }

  function decide() {
    if (S.act) return S.act.name;
    if (S.force) return S.force.name;
    if (S.carrying) return S.speed > 700 ? 'run' : 'carry';
    if (S.swayUntil > S.clock) return 'sway';
    if (S.scroll > 0) return 'scroll';
    if (S.moving) return S.speed > 520 ? 'run' : 'walk';
    if (S.meow > 0) return 'meow';
    if (S.loading) return 'load';
    if (S.still > opts.sleepAfter) return 'sleep';
    if (S.still > opts.sleepAfter * 0.7) return 'lie';
    if (S.still > 1.8) return 'sit';
    return 'idle';
  }

  function update(dt, px, py) {
    dt = clamp(dt || 0, 0, 0.1);
    if (!isFinite(px) || !isFinite(py)) { px = S.px; py = S.py; }
    if (!S.ready) { S.px = S.x = px; S.py = S.y = py; S.ready = true; }
    S.clock += dt;
    const mdx = px - S.px, mdy = py - S.py, ox = S.x, oy = S.y;
    shake(mdx);
    if (S.down) { if (S.pressed) S.pressed = false; else S.dragged += Math.hypot(mdx, mdy); if (S.dragged > 8) S.carrying = true; }
    S.px = px; S.py = py;
    if (opts.mode === 'follow') {
      // カーソルを追いかける。近くまで来たら止まる
      const dx = px - S.x, dy = py - S.y, d = Math.hypot(dx, dy), stop = S.moving ? 12 : 40;
      if (d > stop) { const v = min(1100, 90 + d * 4), k = min(1, v * dt / d); S.x += dx * k; S.y += dy * k; }
    } else { S.x = px; S.y = py; }
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 16);
      S.vx += ((S.x - ox) / dt - S.vx) * k; S.vy += ((S.y - oy) / dt - S.vy) * k;
    }
    S.speed = Math.hypot(S.vx, S.vy);
    S.moving = S.speed > (S.moving ? 14 : 30);
    if (S.moving || abs(mdx) + abs(mdy) > 0.5) {
      if (S.name === 'sleep' && !S.force) act('wake');
      S.still = 0; S.nextIdle = 6 + 5 * abs(sin(S.clock * 7.3));
      if (S.act && (S.act.name === 'stretch' || S.act.name === 'roll' || S.act.name === 'groom') && S.speed > 60) S.act = null;
    } else S.still += dt;
    if (S.rev.length < 3 && abs(S.vx) > 60) S.dir = S.vx > 0 ? 1 : -1;

    // 放っておくと、ときどき気まぐれに動く
    if (!S.act && !S.force && !S.loading && S.still > S.nextIdle && S.still < opts.sleepAfter * 0.65) {
      act(['stretch', 'groom', 'roll'][Math.floor(abs(sin(S.clock * 12.9)) * 2.999)]);
      S.nextIdle = S.still + 9;
    }
    if (S.act) { S.act.t += dt; if (S.act.t >= TIME[S.act.name]) S.act = null; }
    if (S.force) { S.force.left -= dt; if (S.force.left <= 0) S.force = null; }
    S.scroll = max(0, S.scroll - dt); S.meow = max(0, S.meow - dt);

    const name = decide();
    if (name !== S.name) { S.name = name; S.t = 0; S.fx = 0; }
    S.t = S.act ? S.act.t : name === 'meow' ? TIME.meow - S.meow : S.t + dt;
    S.fx += dt;
    const forced = S.force && S.force.name === name;
    const v = forced ? (name === 'run' ? 800 : 220) : S.speed;
    if (name === 'walk' || name === 'carry') S.ph += dt * clamp(v / opts.scale / 22, 5, 19);
    else if (name === 'run') S.ph += dt * clamp(v / opts.scale / 48, 14, 24);
    else if (name === 'scroll' && forced) S.ph += dt * 8;

    // 目標のポーズへなめらかに近づける。これで動きの切り替わりがつながる
    const goal = pose(name, S.t, S.ph, S.dir);
    if (S.meow > 0 && name !== 'meow') { goal.mouth = 1; goal.hr -= 0.2; }
    const quick = { left: 45, right: 45, both: 45, run: 34, walk: 26, carry: 26, scroll: 26, spin: 30, wake: 24, sway: 20 }[name] || 9;
    const q = 1 - Math.exp(-dt * quick), c = S.cur;
    for (const key in goal) if (key !== 'rot' && key !== 'eye') c[key] += (goal[key] - c[key]) * q;
    c.eye = goal.eye;
    if (name === 'spin' || name === 'roll') c.rot = goal.rot;
    else { c.rot -= Math.round(c.rot / TAU) * TAU; c.rot += (goal.rot - c.rot) * q; }

    const fk = 1 - Math.exp(-dt * 18);
    S.face += (S.dir - S.face) * fk; if (abs(S.dir - S.face) < 0.01) S.face = S.dir;
    const lean = S.moving && S.rev.length < 3 && name !== 'scroll' ? clamp(Math.atan2(S.vy, abs(S.vx) + 200), -1, 1) * 0.45 : 0;
    S.pitch += (lean - S.pitch) * (1 - Math.exp(-dt * 10));
    const wantYarn = S.carrying || (forced && name === 'carry');
    S.carry += ((wantYarn ? 1 : 0) - S.carry) * fk; S.turn += S.vx * dt * 0.02;
    if (S.ball) { const o = S.ball; o.t += dt; o.x += o.vx * dt; o.vx *= Math.exp(-dt * 2.2); if (ballView().alpha <= 0) S.ball = null; }
  }

  // 向き・大きさ・傾きをまとめた変換。hot(ポインタ位置)が原点に来る
  function place(p, face, s, pitch, ox, oy) {
    const f = abs(face) < 0.25 ? (face < 0 ? -0.25 : 0.25) : face, piv = { x: 2, y: -22 };
    const cr = cos(p.rot), sr = sin(p.rot), cp = cos(pitch), sp = sin(pitch);
    // 体の中心で回す → ポインタを原点にする → 傾ける → 向きと大きさ
    const tx = piv.x - (cr * piv.x - sr * piv.y) - HOT.x, ty = piv.y - (sr * piv.x + cr * piv.y) - HOT.y + p.oy;
    const a = cp * cr - sp * sr, b = sp * cr + cp * sr;
    M = [a * f * s, b * s, -b * f * s, a * s, (cp * tx - sp * ty) * f * s + ox, (sp * tx + cp * ty) * s + oy];
    unit = s;
  }
  const flat = (s, ox, oy) => { M = [s, 0, 0, s, ox || 0, oy || 0]; unit = s; };

  let held = { n: 0, name: '', t: 0 };
  function pxDot() {
    const h = G / 2, dark = ink('18181c'), gold = ink('ffc928');
    for (let j = -2; j <= 1; j++) for (let i = -2; i <= 1; i++) {
      const edgeI = i === -2 || i === 1, edgeJ = j === -2 || j === 1;
      if (!edgeI && !edgeJ) dab(h + i, h + j, gold); else if (!(edgeI && edgeJ)) dab(h + i, h + j, dark);
    }
  }

  // ポインタ位置(追いかけモードでは猫の位置)を原点とした描画命令を作り、使った長さを返す
  function draw() {
    const pixel = opts.style === 'pixel';
    if (pixel && held.n && held.name === S.name && !S.ball && S.clock - held.t < 1 / 12 - 1 / 120) { n = held.n; return n; }
    n = 0;
    const s = opts.scale, p = S.cur;
    if (pixel) pxStart(reach(), s);
    if (S.ball) { flat(s); const b = ballView(); yarn(b.x / s, b.y / s, 8.5, S.ball.x / s / 8.5, max(0, b.alpha)); }
    place(p, pixel ? S.dir : S.face, s, pixel ? 0 : S.pitch, 0, 0);
    drawCat(p, { carry: S.carry, turn: S.turn });
    const hx = M[0] * (p.cx + p.dx) + M[2] * (p.cy + p.dy) + M[4], hy = M[1] * (p.cx + p.dx) + M[3] * (p.cy + p.dy) + M[5];
    flat(s);
    if (S.meow > 0) { const u = 1 - S.meow / TIME.meow, k = 0.7 + 0.5 * min(1, u * 6); text('MEOW!', hx / s, hy / s - 34 - 6 * u - 5 * k, k, min(1, (1 - u) * 5)); }
    if (S.name === 'sleep') for (let i = 0; i < 3; i++) { const u = ((S.fx / 3 + i / 3) % 1); if (S.fx > i) text('Z', hx / s + S.dir * (10 + u * 14), hy / s - 24 - u * 34 - (pixel ? 10 : 0), 0.5 + u * 0.55, sin(u * PI)); }
    if (S.name === 'load') for (let i = 0; i < 3; i++) { const u = max(0, sin(S.fx * 6 - i * 0.9)); begin(); oval(hx / s + (i - 1) * 10, hy / s - 29 - u * 5, 3, 3); stroke(4, 'ffffff'); fill('18181c'); }
    if (S.name === 'spin' && S.t > 0.5) for (let i = 0; i < 3; i++) { const g = S.fx * 5 + i * TAU / 3; begin(); star(hx / s + cos(g) * 19, hy / s - 15 - (pixel ? 10 : 0) + sin(g) * 6, 5); stroke(3, 'ffffff'); fill('ffc928'); }
    if (opts.dot && opts.mode === 'replace') {
      if (pixel) pxDot(); else { flat(1); begin(); oval(0, 0, 2.6, 2.6); stroke(3.4, 'ffffff'); stroke(1.4, '18181c'); fill('ffc928'); }
    }
    if (pixel) { pxFlush(); held = { n, name: S.name, t: S.clock }; }
    return n;
  }
  function star(x, y, r) { const p = []; for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r * 0.45 : r; p.push([x + cos(a) * q, y + sin(a) * q]); } poly(p); }

  // 1コマだけ描く(コマ一覧と骨格表示用)。u は 0〜1、原点は猫の中央の地面
  function frame(name, u, scale) {
    n = 0; held.n = 0;
    const loop = name === 'walk' || name === 'run' || name === 'carry' || name === 'scroll';
    const p = pose(name, u * TIME[name], loop ? u * TAU : 0, 1);
    if (opts.style === 'pixel') pxStart(165 * scale, scale);
    place(p, 1, scale, 0, HOT.x * scale, HOT.y * scale);
    const b = drawCat(p, { carry: name === 'carry' ? 1 : 0 });
    if (px) pxFlush();
    if (opts.bones) drawBones(b);
    return n;
  }

  return {
    buf, opts, input, play, update, draw, frame,
    times: TIME,
    set(k, v) { if (k in opts) { opts[k] = v; held.n = 0; } },
    get cell() { return cellOf(opts.scale); },
    get state() { return S.name; },
    get carrying() { return S.carrying; },
    get x() { return S.x; }, get y() { return S.y; },
    // 描く範囲の半径。ウィンドウの大きさを決めるのに使う
    get reach() { return reach(); },
    // 1秒に何回描けば足りるか。止まっているときは減らして電池を節約する
    get fps() {
      if (S.moving || S.act || S.force || S.ball || S.carrying || S.meow > 0 || S.scroll > 0 || S.swayUntil > S.clock || S.t < 0.6) return 60;
      return S.name === 'sleep' ? 10 : S.name === 'lie' ? 12 : 24;
    },
    takeSound() { const v = S.sound; S.sound = 0; return v; }
  };
})();
if (typeof module !== 'undefined') module.exports = Neko;
