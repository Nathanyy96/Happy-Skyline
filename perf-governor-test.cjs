'use strict';
// 效能攔截器單元測試：預測升載、尖刺熔斷、堆積守衛、遲滯恢復、零模擬干預。
// 執行：node perf-governor-test.cjs（本機若無 node，可改由 dist/tests/perf-governor-check.html 在瀏覽器跑同等斷言）
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const { PerfGovernor } = await import('./dist/perf-governor.js');
  const lines = [];
  const pass = (m) => { lines.push('PASS ' + m); console.log('PASS ' + m); };
  let now = 1000;
  const feed = (g, ms, n, heap) => { for (let i = 0; i < n; i++) { now += 16; g.beginFrame(now, ms, heap); } };

  // 1. 穩定幀：全程 L0，不動任何預算。
  {
    const g = new PerfGovernor();
    feed(g, 16.6, 700);
    assert.equal(g.level, 0);
    assert.equal(g.plan.steps, 8);
    assert.equal(g.plan.budget, 100);
    assert.equal(g.plan.deferSave, false);
    assert.equal(g.statusSuffix(), '');
    pass('stable frames stay at L0 with full budgets and empty status');
  }

  // 2. 預測性升載：斜坡上升時，在 EMA 還沒越線前就先升載。
  {
    const g = new PerfGovernor();
    feed(g, 12, 120);
    let escalatedAt = -1, emaAtEscalation = 0;
    for (let i = 0; i < 150; i++) {
      now += 16;
      g.beginFrame(now, 12 + (i * 20) / 150);
      if (g.level >= 1 && escalatedAt < 0) { escalatedAt = i; emaAtEscalation = g.frameEma; }
    }
    assert(escalatedAt >= 0, 'governor must escalate on a rising slope');
    assert(emaAtEscalation < 28, `pre-emptive: escalated while EMA=${emaAtEscalation.toFixed(1)}<28 (frame ${escalatedAt})`);
    pass(`ramp escalates early at frame ${escalatedAt} while frame EMA=${emaAtEscalation.toFixed(1)}ms`);
  }

  // 3. 持續過載直上 L4（保命）：步數、人車、解析度、存檔全降。
  {
    const g = new PerfGovernor();
    feed(g, 16.6, 100);
    feed(g, 50, 120);
    assert.equal(g.level, 4);
    assert.equal(g.plan.steps, 2);
    assert.equal(g.plan.budget, 12);
    assert.equal(g.plan.pixelRatio, 0.7);
    assert.equal(g.plan.stride, 8);
    assert.equal(g.plan.deferSave, true);
    assert.match(g.statusSuffix(), /L4/);
    pass('sustained 50ms frames reach L4 with min steps, min budget and deferred saves');
  }

  // 4. 單幀尖刺熔斷：一次 300ms 直接跳 L3 以上。
  {
    const g = new PerfGovernor();
    feed(g, 16.6, 120);
    now += 16;
    g.beginFrame(now, 300);
    assert(g.level >= 3, `spike must fuse, got L${g.level}`);
    pass(`single 300ms spike fuses straight to L${g.level}`);
  }

  // 5. 堆積守衛：堆積 90% 時即使幀率正常也升載暫緩存檔。
  {
    const g = new PerfGovernor();
    feed(g, 16.6, 120);
    now += 16;
    g.beginFrame(now, 16.6, { usedJSHeapSize: 900, jsHeapSizeLimit: 1000 });
    assert(g.level >= 3, `heap pressure must escalate, got L${g.level}`);
    assert.equal(g.plan.deferSave, true);
    pass('heap ratio 0.9 escalates and defers autosave before OOM');
  }

  // 6. 遲滯恢復：好幀要連續 300 才降一級，不震盪。
  {
    const g = new PerfGovernor({ recoverFrames: 300 });
    feed(g, 16.6, 100);
    feed(g, 50, 120);
    assert.equal(g.level, 4);
    feed(g, 16.6, 200);
    assert.equal(g.level, 4, 'must not recover early');
    feed(g, 16.6, 120);
    assert.equal(g.level, 3);
    feed(g, 16.6, 300);
    assert.equal(g.level, 2);
    pass('recovery steps down one level per 300 good frames without flapping');
  }

  // 7. 確定性：同一輸入序列，兩個實例等級軌跡完全一致。
  {
    const seq = [16.6, 17.1, 22.4, 31.7, 28.2, 300, 16.6, 16.6, 45, 16.6];
    const run = () => { const g = new PerfGovernor(); const trace = []; for (const ms of seq) { now += 16; g.beginFrame(now, ms); trace.push(g.level); } return trace; };
    assert.deepEqual(run(), run());
    pass('identical input sequences produce identical level traces');
  }

  // 8. 零模擬干預：計畫裡沒有 dt／步進語義，原始碼不碰 city.step。
  {
    const g = new PerfGovernor();
    feed(g, 50, 120);
    assert(!('dt' in g.plan) && !('stepDt' in g.plan) && !('skipSim' in g.plan));
    const src = fs.readFileSync('./dist/perf-governor.js', 'utf8');
    assert(!src.includes('city.step') && !src.includes('.step('), 'governor must never step the simulation');
    const levels = [0, 1, 2, 3, 4].map((lv) => { g._applyLevel(lv); return { ...g.plan }; });
    for (let i = 1; i < levels.length; i++) {
      assert(levels[i].steps <= levels[i - 1].steps, 'steps monotonic');
      assert(levels[i].budget <= levels[i - 1].budget, 'budget monotonic');
      assert(levels[i].simBudgetMs <= levels[i - 1].simBudgetMs, 'sim budget monotonic');
      assert(levels[i].stride >= levels[i - 1].stride, 'stride monotonic');
      assert(levels[i].hudEvery >= levels[i - 1].hudEvery, 'hud cadence monotonic');
    }
    assert(levels.slice(0, 2).every((p) => !p.deferSave) && levels.slice(2).every((p) => p.deferSave));
    pass('plan only paces frames/HUD/saves; shed table is monotonic and sim-hash safe');
  }

  fs.writeFileSync('validation-perf-governor.txt', lines.join('\n') + '\n');
})().catch((e) => { console.error('FAIL ' + (e && e.stack || e)); process.exit(1); });
