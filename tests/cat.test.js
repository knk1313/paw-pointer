// 使い方: node tests/cat.test.js
// マウスの動きをまねた入力を流し、決めた状態に移るかを確かめる
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../Resources/cat.js'), 'utf8');
const fresh = () => new Function(src.replace("if (typeof module", "if (false && typeof module") + ';return Neko;')();
const DT = 1 / 60;
let ok = 0;
function test(name, fn) { fn(); ok++; console.log('ok  ' + name); }
function run(N, sec, at) {
  const seen = new Set();
  for (let i = 0; i < sec * 60; i++) {
    const p = at ? at(i * DT) : [N.x, N.y];
    N.update(DT, p[0], p[1]);
    const n = N.draw(); assert(n > 100 && n < N.buf.length - 100, '命令の長さ ' + n);
    for (let k = 0; k < n; k++) assert(Number.isFinite(N.buf[k]), '数値でない値');
    seen.add(N.state);
  }
  return seen;
}
function extent(N) {
  const n = N.draw(); let far = 0, k = 0;
  while (k < n) {
    const op = N.buf[k++];
    if (op === 1 || op === 2) { far = Math.max(far, Math.abs(N.buf[k]), Math.abs(N.buf[k + 1])); k += 2; }
    else if (op === 5) k += 4; else if (op === 6) k += 5;
  }
  return far;
}
const start = () => { const N = fresh(); N.update(DT, 400, 300); return N; };

test('walks when the pointer moves slowly', () => assert(run(start(), 1, t => [400 + 200 * t, 300]).has('walk')));
test('runs when the pointer moves fast', () => assert(run(start(), 1, t => [400 + 1200 * t, 300]).has('run')));
test('swats with the matching paw on left, right and middle click, then returns to idle', () => ['left', 'right', 'both'].forEach((s, i) => { const N = start(); N.input('down', i); assert(run(N, 0.2).has(s)); N.input('up', i); run(N, 0.6); assert.equal(N.state, 'idle'); }));
test('carries the yarn while dragging and stops on release', () => { const N = start(); N.input('down', 0); assert(run(N, 1, t => [400 + 200 * t, 300]).has('carry')); N.input('up', 0); run(N, 1); assert.notEqual(N.state, 'carry'); });
test('climbs while scrolling and returns to idle afterwards', () => { const N = start(); N.input('scroll', 5); assert(run(N, 0.1).has('scroll')); run(N, 1); assert.equal(N.state, 'idle'); });
test('meows exactly once per volume change', () => { const N = start(); N.input('volume'); assert.equal(N.takeSound(), 1); assert.equal(N.takeSound(), 0); assert(run(N, 0.3).has('meow')); });
test('sways without tumbling on a gentle shake', () => { const s = run(start(), 2, t => [400 + 40 * Math.sin(t * 16), 300]); assert(s.has('sway')); assert(!s.has('spin')); });
test('tumbles on a hard shake', () => assert(run(start(), 1.5, t => [400 + 160 * Math.sin(t * 28), 300]).has('spin')));
test('neither sways nor tumbles on ordinary back-and-forth movement', () => { const s = run(start(), 4, t => [400 + 300 * Math.sin(t * 2.5), 300]); assert(!s.has('sway') && !s.has('spin')); });
test('sits, lies down and sleeps when left alone, and wakes on movement', () => { const N = start(); const s = run(N, 45); ['sit', 'lie', 'sleep'].forEach(x => assert(s.has(x), x)); assert.equal(N.state, 'sleep'); assert.equal(N.fps, 10); assert(run(N, 0.3, t => [N.x + 1, 300]).has('wake')); });
test('asks for 60 frames per second while active and fewer at rest', () => { const N = start(); run(N, 0.5, t => [400 + 200 * t, 300]); assert.equal(N.fps, 60); run(N, 3); assert(N.fps < 60); N.input('down', 0); assert.equal(N.fps, 60); });
test('waits in the loading pose until loading ends', () => { const N = start(); N.input('loading', 1); assert(run(N, 1).has('load')); N.input('loading', 0); run(N, 0.3); assert.notEqual(N.state, 'load'); });
test('stays on the pointer in replace mode and stops near it in follow mode', () => {
  let N = start(); N.update(DT, 900, 700); assert.equal(N.x, 900); assert.equal(N.y, 700);
  N = start(); N.set('mode', 'follow'); N.update(DT, 1000, 300); assert(N.x < 500); run(N, 4, () => [1000, 300]); assert(Math.abs(N.x - 1000) <= 41); assert.notEqual(N.state, 'run');
});
test('keeps every pose inside the window', () => {
  let worst = 0;
  for (const name of Object.keys(fresh().times)) for (const d of [-1, 1]) {
    const N = start(); run(N, 0.5, t => [400 + d * 120 * t, 300]); N.play(name, 3);
    for (let i = 0; i < 180; i++) { N.update(DT, N.x, N.y); worst = Math.max(worst, extent(N)); }
  }
  assert(worst + 3 <= fresh().reach, `最大 ${worst.toFixed(1)} / 範囲 ${fresh().reach}`);
});
test('keeps yarn dropped at high speed inside the window until it fades, at every size', () => {
  for (const scale of [0.5, 0.7, 1, 1.4]) for (const d of [-1, 1]) {
    const N = start(); N.set('scale', scale); N.input('down', 0); run(N, 0.5, t => [400 + d * 1500 * t, 300]);
    assert(N.carrying); N.input('up', 0);
    let worst = 0;
    for (let i = 0; i < 90; i++) { N.update(DT, N.x, N.y); worst = Math.max(worst, extent(N)); }
    assert(worst + 3 <= N.reach, `scale ${scale}: ${worst.toFixed(1)} / ${N.reach}`);
  }
});
test('fades dropped yarn out before the window edge when the cat keeps moving, in both modes', () => {
  for (const mode of ['replace', 'follow']) for (const scale of [0.5, 0.7, 1.4]) for (const speed of [800, 1500, 3000]) for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0.7, -0.7]]) {
    const N = start(); N.set('mode', mode); N.set('scale', scale); N.input('down', 0);
    let x = 400, y = 300, v = speed;
    const step = () => { x += ax * v * DT; y += ay * v * DT; N.update(DT, x, y); };
    for (let i = 0; i < 30; i++) step();
    assert(N.carrying); N.input('up', 0);
    let worst = 0;
    for (let i = 0; i < 90; i++) { v *= Math.exp(-DT / 0.1); step(); worst = Math.max(worst, extent(N)); }
    assert(worst + 3 <= N.reach, `${mode} ${scale} ${speed} ${ax},${ay}: ${worst.toFixed(1)} / ${N.reach}`);
  }
});
test('ignores a repeated release, so the app may resend one it might have missed', () => {
  const N = start(); N.input('down', 0); run(N, 0.5, t => [400 + 200 * t, 300]); N.input('up', 0); run(N, 3);
  const before = N.state; N.input('up', 0); assert.equal(N.carrying, false); run(N, 0.1); assert.equal(N.state, before); assert(N.fps < 60);
});
test('forgets carried yarn, queued moves and queued sound on reset, so nothing replays after a pause', () => {
  const N = start(); N.input('down', 0); run(N, 0.5, t => [400 + 200 * t, 300]); assert(N.carrying);
  N.play('spin'); N.play('meow'); N.input('scroll', 5); N.input('reset');
  assert.equal(N.takeSound(), 0); assert.equal(N.carrying, false);
  const seen = run(N, 1); ['spin', 'meow', 'scroll', 'carry'].forEach(x => assert(!seen.has(x), x));
  assert(N.fps < 60);
});
function points(N) {
  const n = N.draw(), out = []; let k = 0;
  while (k < n) {
    const op = N.buf[k++];
    if (op === 1 || op === 2) { out.push(N.buf[k], N.buf[k + 1]); k += 2; }
    else if (op === 5) k += 4; else if (op === 6) k += 5;
  }
  return out;
}
test('draws only whole cells, at every size and in every state', () => {
  for (const scale of [0.5, 0.7, 1, 1.4]) for (const name of Object.keys(fresh().times)) {
    const N = start(); N.set('scale', scale); N.play(name, 3);
    assert(N.cell >= 2 && Number.isInteger(N.cell));
    for (let i = 0; i < 40; i++) { N.update(DT, 400 + i * 3, 300); assert(points(N).every(v => v % N.cell === 0), `${name} ${scale}`); }
  }
});
test('has the pixel look only: asking for another style changes nothing', () => {
  const N = start(); N.set('style', 'smooth'); N.update(DT, 400, 300);
  assert(points(N).every(v => v % N.cell === 0));
});
test('draws the skeleton as lines on top of the cells when bones are switched on', () => {
  const strokes = N => { const n = N.frame('walk', 0.3, 1); let k = 0, count = 0; while (k < n) { const op = N.buf[k++]; if (op === 1 || op === 2) k += 2; else if (op === 5) k += 4; else if (op === 6) { count++; k += 5; } } return count; };
  const N = start(); assert.equal(strokes(N), 0);
  N.set('bones', true); assert(strokes(N) >= 2);
});
test('holds each sprite frame for a twelfth of a second while the state is unchanged', () => {
  const N = start(); let last = '', count = 0;
  for (let i = 0; i < 60; i++) { N.update(DT, 400 + i * 4, 300); const now = Array.from(N.buf.subarray(0, N.draw())).join(); if (now !== last) count++; last = now; }
  assert(count >= 9 && count <= 14, `${count} frames`);
});
test('repeats the same commands for more than half of the frames it asks for at rest, so the app can skip drawing them again', () => {
  const N = start(); run(N, 2.5); assert.equal(N.state, 'sit');
  let last = '', drawn = 0, asked = 0;
  for (let t = 0; t < 3; t += 1 / N.fps) { N.update(1 / N.fps, N.x, N.y); const now = Array.from(N.buf.subarray(0, N.draw())).join(); if (now !== last) drawn++; last = now; asked++; }
  assert(drawn > 0 && drawn * 2 < asked, `${drawn} of ${asked}`);
});
test('draws letters in solid colours only, so nothing see-through covers the cat', () => {
  const alphas = N => { const n = N.draw(), out = []; let k = 0; while (k < n) { const op = N.buf[k++]; if (op === 1 || op === 2) k += 2; else if (op === 5) { out.push(N.buf[k + 3]); k += 4; } else if (op === 6) k += 5; } return out; };
  for (const scale of [0.5, 1]) {
    const N = start(); N.set('scale', scale); N.play('sleep', 9);
    for (let i = 0; i < 480; i++) { N.update(DT, 400, 300); assert(alphas(N).every(a => a === 1), `sleep frame ${i}`); }
    N.input('reset'); N.play('meow');
    for (let i = 0; i < 60; i++) { N.update(DT, 400, 300); assert(alphas(N).every(a => a === 1), `meow frame ${i}`); }
  }
});
function grid(N) {
  const n = N.draw(), c = N.cell, out = new Map(); let k = 0, xs = [], ys = [], rects = [];
  while (k < n) {
    const op = N.buf[k++];
    if (op === 0) rects = [];
    else if (op === 1) { xs = [N.buf[k]]; ys = [N.buf[k + 1]]; k += 2; }
    else if (op === 2) { xs.push(N.buf[k]); ys.push(N.buf[k + 1]); k += 2; }
    else if (op === 4) rects.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    else if (op === 5) {
      const colour = [0, 1, 2].map(i => Math.round(N.buf[k + i] * 255).toString(16).padStart(2, '0')).join('');
      for (const r of rects) for (let y = r[1]; y < r[3]; y += c) for (let x = r[0]; x < r[2]; x += c) out.set(x + ',' + y, colour);
      k += 4;
    } else if (op === 6) k += 5;
  }
  return { out, c };
}
test('reaches the pointer with a paw pad on every click, and keeps both eyes visible', () => {
  for (const scale of [0.5, 0.7, 1, 1.4]) for (const button of [0, 1, 2]) for (const d of [-1, 1]) {
    const N = start(); N.set('scale', scale); N.set('dot', false);
    run(N, 0.5, t => [400 + d * 200 * t, 300]); run(N, 1);
    N.input('down', button); N.input('up', button);
    let touched = false;
    for (let i = 0; i < 24; i++) {
      N.update(DT, N.x, N.y);
      const { out, c } = grid(N), where = `scale ${scale}, button ${button}, direction ${d}, frame ${i}`;
      assert.equal([...out.values()].filter(v => v === 'ffd21f').length, 4, 'eyes: ' + where);
      for (const [key, colour] of out) { const [x, y] = key.split(',').map(Number); if (colour === 'f08a9b' && Math.abs(x) <= 3 * c && Math.abs(y) <= 3 * c) touched = true; }
    }
    assert(touched, `no paw pad near the pointer: scale ${scale}, button ${button}, direction ${d}`);
  }
});
test('shows at least four eye cells in every state where no paw covers the face, also while lying down, dizzy or rolling', () => {
  for (const scale of [0.5, 0.7, 1, 1.4]) for (const name of ['idle', 'walk', 'run', 'sit', 'load', 'lie', 'sleep', 'wake', 'spin', 'sway', 'stretch', 'meow', 'roll']) {
    const N = start(); N.set('scale', scale); N.set('dot', false); N.play(name, 4);
    for (let i = 0; i < 150; i++) {
      N.update(DT, N.x, N.y);
      const eyes = [...grid(N).out.values()].filter(v => v === 'ffd21f').length;
      assert(eyes >= 4, `${name}, scale ${scale}, frame ${i}: ${eyes} eye cells`);
    }
  }
});
test('does not count pointer movement from before a click as a drag, so a plain click never picks up the yarn', () => {
  const N = start(); N.input('down', 0); N.update(DT, 440, 300); assert.equal(N.carrying, false);
  N.input('up', 0);
  const seen = run(N, 1.5); assert(!seen.has('carry'));
  assert([...grid(N).out.values()].every(v => v !== 'e4567b'));
});
function shape(N) {
  const { out } = grid(N); let x = 0, y = 0, ex = 0, eyes = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [key, colour] of out) {
    const [a, b] = key.split(',').map(Number); x += a; y += b;
    x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
    if (colour === 'ffd21f') { ex += a; eyes++; }
  }
  return { x: N.x + x / out.size, y: N.y + y / out.size, eyeSide: Math.sign(ex / eyes - x / out.size), wide: x1 - x0, tall: y1 - y0 };
}
const follower = scale => { const N = fresh(); N.set('mode', 'follow'); N.set('scale', scale || 0.5); N.update(DT, 100, 300); run(N, 3, () => [400, 300]); return N; };
test('turns around in place in follow mode, so its body never jumps sideways', () => {
  const N = follower(); let last = shape(N), worst = 0;
  for (const target of [150, 650, 380, 420]) for (let i = 0; i < 120; i++) {
    N.update(DT, target, 300); const now = shape(N);
    worst = Math.max(worst, Math.hypot(now.x - last.x, now.y - last.y)); last = now;
  }
  assert(worst < 20, `the body moved ${worst.toFixed(1)}px in one frame`);
});
test('stays where it is in follow mode while the pointer moves nearby, and turns to face it', () => {
  const N = follower(), home = shape(N);
  const seen = run(N, 3, t => [400 + 22 * Math.sin(t * 3), 300 + 12 * Math.sin(t * 2)]);
  assert(!seen.has('walk') && !seen.has('run'));
  assert(Math.hypot(shape(N).x - home.x, shape(N).y - home.y) < 6);
  assert.equal(shape(N).eyeSide, 1);
  run(N, 0.5, () => [346, 300]);
  assert.equal(shape(N).eyeSide, -1);
  assert(Math.abs(shape(N).x - home.x) < 14);
});
test('waits a moment in follow mode, then runs to a far pointer and stops with its paw on it', () => {
  const N = follower(), home = shape(N);
  run(N, 0.06, () => [1000, 500]);
  assert(Math.hypot(shape(N).x - home.x, shape(N).y - home.y) < 4);
  const seen = run(N, 4, () => [1000, 500]);
  assert(seen.has('run'));
  assert(Math.abs(N.x - 1000) <= 3 && Math.abs(N.y - 500) <= 3, `stopped at ${N.x}, ${N.y}`);
  assert(['idle', 'sit'].includes(N.state));
});
test('strolls instead of running for a short hop in follow mode', () => {
  const N = follower(), seen = run(N, 3, () => [460, 300]);
  assert(seen.has('walk') && !seen.has('run'));
  assert(Math.abs(N.x - 460) <= 3);
});
test('sleeps on in follow mode while the pointer moves nearby, and wakes up to chase when it goes far', () => {
  const N = follower(); N.set('sleepAfter', 2); run(N, 3); assert.equal(N.state, 'sleep');
  run(N, 1, t => [400 + 15 * Math.sin(t * 5), 300]); assert.equal(N.state, 'sleep');
  const seen = run(N, 3, () => [900, 300]);
  assert(seen.has('wake') && seen.has('run'));
  assert(Math.abs(N.x - 900) <= 3);
});
test('leans along its path when chasing up or down in follow mode, and stays inside the window', () => {
  for (const scale of [0.5, 1.4]) for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]]) {
    const N = follower(scale); let upright = 0, level = 0;
    for (let i = 0; i < 180; i++) {
      N.update(DT, 400 + ax * 500, 300 + ay * 500);
      assert(extent(N) + 3 <= N.reach, `outside the window: scale ${scale}, direction ${ax},${ay}, frame ${i}`);
      if (N.state === 'run') { const now = shape(N); if (now.tall > now.wide) upright++; else level++; }
    }
    if (ax === 0) assert(upright > level, `not leaning: direction ${ax},${ay}`);
    if (ay === 0) assert.equal(upright, 0);
  }
});
test('forgets the chase when switched from follow to replace mode, so it can rest at a low frame rate', () => {
  const N = follower(); run(N, 0.3, () => [900, 300]); N.set('mode', 'replace'); run(N, 5);
  assert(N.fps < 60);
});
test('still arrives in follow mode when frames are slow', () => {
  for (const step of [0.05, 0.1]) for (const scale of [0.5, 1.4]) {
    const N = follower(scale);
    for (let i = 0; i < 8 / step; i++) N.update(step, 1000, 500);
    assert(Math.abs(N.x - 1000) <= 3 && Math.abs(N.y - 500) <= 3, `step ${step}, scale ${scale}: stopped at ${N.x.toFixed(1)}, ${N.y.toFixed(1)}`);
  }
});
test('stands still in follow mode while holding the yarn next to the pointer', () => {
  const N = follower(); N.input('down', 0); run(N, 1.5, t => [400 + 10 * Math.min(1, t * 4), 300]); assert(N.carrying);
  const frames = new Set();
  for (let i = 0; i < 30; i++) { N.update(DT, 410, 300); frames.add(Array.from(N.buf.subarray(0, N.draw())).join()); }
  assert.equal(frames.size, 1);
});
test('shows the loading pose at once even in the middle of grooming, and for at least a second however short the loading is', () => {
  for (const fidget of ['groom', 'stretch', 'roll']) {
    const N = start(); N.play(fidget); run(N, 0.3); assert.equal(N.state, fidget);
    N.input('loading', 1); N.update(DT, N.x, N.y); assert.equal(N.state, 'load');
    N.input('loading', 0);
    const during = run(N, 1); assert.equal(during.size, 1); assert(during.has('load'));
    run(N, 0.6); assert.notEqual(N.state, 'load');
  }
});
test('does not start grooming or stretching while something is loading', () => {
  const N = start(); N.input('loading', 1);
  const seen = run(N, 14); assert.deepEqual([...seen], ['load']);
});
test('redraws at once after a reset, so dropped yarn does not linger', () => {
  const N = start(); N.input('down', 0); run(N, 0.5, t => [400 + 900 * t, 300]); N.input('up', 0); N.update(DT, N.x, N.y); N.draw();
  N.input('reset');
  const now = Array.from(N.buf.subarray(0, N.draw())).join(); N.set('coat', 'black');
  assert.equal(now, Array.from(N.buf.subarray(0, N.draw())).join());
});
test('survives invalid input', () => { const N = start(); N.update(NaN, NaN, Infinity); N.update(100, 1e6, -1e6); N.play('nothing'); N.set('nothing', 1); run(N, 0.5); });
{ const N = start(); const t0 = process.hrtime.bigint(); for (let i = 0; i < 6000; i++) { N.update(DT, 400 + i, 300); N.draw(); } console.log(`1コマの計算 ${(Number(process.hrtime.bigint() - t0) / 6e9).toFixed(3)} ms、命令 ${N.draw()} 個`); }
console.log(`${ok}件すべて成功`);
