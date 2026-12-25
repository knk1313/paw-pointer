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
const start = () => { const N = fresh(); N.update(DT, 400, 300); return N; };

test('ゆっくり動かすと歩く', () => assert(run(start(), 1, t => [400 + 200 * t, 300]).has('walk')));
test('速く動かすと走る', () => assert(run(start(), 1, t => [400 + 1200 * t, 300]).has('run')));
test('左・右・中クリックで叩く', () => ['left', 'right', 'both'].forEach((s, i) => { const N = start(); N.input('down', i); assert(run(N, 0.2).has(s)); N.input('up', i); run(N, 0.6); assert.equal(N.state, 'idle'); }));
test('ドラッグで糸玉をくわえ、離すとやめる', () => { const N = start(); N.input('down', 0); assert(run(N, 1, t => [400 + 200 * t, 300]).has('carry')); N.input('up', 0); run(N, 1); assert.notEqual(N.state, 'carry'); });
test('スクロールで登り、止めると戻る', () => { const N = start(); N.input('scroll', 5); assert(run(N, 0.1).has('scroll')); run(N, 1); assert.equal(N.state, 'idle'); });
test('音量変更で一度だけ鳴く', () => { const N = start(); N.input('volume'); assert.equal(N.takeSound(), 1); assert.equal(N.takeSound(), 0); assert(run(N, 0.3).has('meow')); });
test('やさしく振ると揺れる(転ばない)', () => { const s = run(start(), 2, t => [400 + 40 * Math.sin(t * 16), 300]); assert(s.has('sway')); assert(!s.has('spin')); });
test('強く振ると転ぶ', () => assert(run(start(), 1.5, t => [400 + 160 * Math.sin(t * 28), 300]).has('spin')));
test('普通の往復では揺れも転びもしない', () => { const s = run(start(), 4, t => [400 + 300 * Math.sin(t * 2.5), 300]); assert(!s.has('sway') && !s.has('spin')); });
test('放っておくと 座る→寝そべる→寝る、動かすと起きる', () => { const N = start(); const s = run(N, 45); ['sit', 'lie', 'sleep'].forEach(x => assert(s.has(x), x)); assert.equal(N.state, 'sleep'); assert.equal(N.fps, 10); assert(run(N, 0.3, t => [N.x + 1, 300]).has('wake')); });
test('動いているあいだは60回描き、止まると減らす', () => { const N = start(); run(N, 0.5, t => [400 + 200 * t, 300]); assert.equal(N.fps, 60); run(N, 3); assert(N.fps < 60); N.input('down', 0); assert.equal(N.fps, 60); });
test('読み込み中のポーズ', () => { const N = start(); N.input('loading', 1); assert(run(N, 1).has('load')); N.input('loading', 0); run(N, 0.1); assert.notEqual(N.state, 'load'); });
test('置き換えモードは遅れず、追いかけモードは近くまで行って止まる', () => {
  let N = start(); N.update(DT, 900, 700); assert.equal(N.x, 900); assert.equal(N.y, 700);
  N = start(); N.set('mode', 'follow'); N.update(DT, 1000, 300); assert(N.x < 500); run(N, 4, () => [1000, 300]); assert(Math.abs(N.x - 1000) <= 41); assert.notEqual(N.state, 'run');
});
test('猫の絵がウィンドウの範囲に収まる', () => {
  let worst = 0;
  for (const name of Object.keys(fresh().times)) for (const d of [-1, 1]) {
    const N = start(); run(N, 0.5, t => [400 + d * 120 * t, 300]); N.play(name, 3);
    for (let i = 0; i < 180; i++) { N.update(DT, N.x, N.y); const n = N.draw(); let k = 0;
      while (k < n) { const o = N.buf[k++]; if (o === 1 || o === 2) { worst = Math.max(worst, Math.abs(N.buf[k]), Math.abs(N.buf[k + 1])); k += 2; } else if (o === 5) k += 4; else if (o === 6) k += 5; } }
  }
  assert(worst + 3 <= fresh().reach, `最大 ${worst.toFixed(1)} / 範囲 ${fresh().reach}`);
});
test('変な入力でも壊れない', () => { const N = start(); N.update(NaN, NaN, Infinity); N.update(100, 1e6, -1e6); N.play('nothing'); N.set('nothing', 1); run(N, 0.5); });
{ const N = start(); const t0 = process.hrtime.bigint(); for (let i = 0; i < 6000; i++) { N.update(DT, 400 + i, 300); N.draw(); } console.log(`1コマの計算 ${(Number(process.hrtime.bigint() - t0) / 6e9).toFixed(3)} ms、命令 ${N.draw()} 個`); }
console.log(`${ok}件すべて成功`);
