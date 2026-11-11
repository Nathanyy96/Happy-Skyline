// 效能攔截器（PerfGovernor）：預測影格崩壞，在主迴圈裡提前逐級降載。
//
// 設計原則
// 1. 只動「渲染 / HUD / 自動儲存」的節奏，絕不動模擬本身：dt 固定 0.05、
//    單步語義不變，只是每幀允許的步數上限下降（慢動作），因此模擬雜湊不受影響。
// 2. 預測而不是事後反應：用影格時間的 EMA＋斜率外推 30 幀，
//    在跨過預算前就升 ...
// 3. 熔斷器：單幀特大尖刺（例如整城序列化存檔的同步卡頓）直接跳級。
// 4. 記憶體守衛：堆積使用率過高時暫緩自動儲存（存檔字串一次配置數 MB，
//    正是分頁崩潰最常見的最後一根稻草）。
// 5. 恢復用遲滯：連續 N 幀良好才降一級，避免在臨界點上下震盪。
// 6. 上升也分級：單幀尖刺／堆積超限才熔斷跳級；預測趨勢逐級升、每級連續確認，
//    避免預測抖動讓渲染預算、車輛顯隱、解析度忽上忽下（降載器自己變成卡頓源）。
//
// 本模組零依賴、無 DOM，可在 Node 直接單元測試。

const LEVELS = [
  // steps: 每幀最多模擬步數；simBudgetMs: 每幀模擬 CPU 上限；
  // budget: 人車取樣上限；pixelRatio: null=不動；
  // hudEvery: HUD 秒數；stride: 場景小更新每 N 幀做一次；lodMul: LOD 週期倍率；
  // deferSave: 暫緩自動儲存（髒標記保留，恢復後補存）。
  { steps: 8, simBudgetMs: 8, budget: 100, pixelRatio: null, hudEvery: 1, stride: 1, lodMul: 1, deferSave: false, name: '正常' },
  { steps: 8, simBudgetMs: 7, budget: 64,  pixelRatio: 1,    hudEvery: 2, stride: 1, lodMul: 1, deferSave: false, name: '預警' },
  { steps: 6, simBudgetMs: 6, budget: 40,  pixelRatio: 1,    hudEvery: 4, stride: 2, lodMul: 2, deferSave: true,  name: '介入' },
  { steps: 4, simBudgetMs: 5, budget: 24,  pixelRatio: 0.85, hudEvery: 8, stride: 4, lodMul: 3, deferSave: true,  name: '緊急' },
  { steps: 2, simBudgetMs: 4, budget: 12,  pixelRatio: 0.7,  hudEvery: 8, stride: 8, lodMul: 4, deferSave: true,  name: '保命' },
];

export class PerfGovernor {
  constructor(options = {}) {
    // 外推地平線（幀）與各級「預測幀時」門檻；可在測試或調參時覆寫。
    this.horizon = options.horizon ?? 30;
    this.upPredicted = options.upPredicted ?? [Infinity, 25, 30, 35, 45];
    this.downPredicted = options.downPredicted ?? [Infinity, 19, 24, 29, 39];
    this.upFrameEma = options.upFrameEma ?? [Infinity, 22, 28, 34, 44];
    this.upSimEma = options.upSimEma ?? [Infinity, 11, 13, 15, 18];
    this.spikeFuse = options.spikeFuse ?? [Infinity, Infinity, Infinity, 140, 260];
    this.heapUp = options.heapUp ?? [Infinity, Infinity, Infinity, 0.82, 0.92];
    this.warmupFrames = options.warmupFrames ?? 90;
    this.recoverFrames = options.recoverFrames ?? 300;
    this.upConfirm = options.upConfirm ?? 3;
    this.window = options.window ?? 30;
    this.enabled = options.enabled ?? true;
    this.level = 0;
    this.frames = 0;
    this.goodStreak = 0;
    this.cappedStreak = 0;
    this._upTarget = 0;
    this._upStreak = 0;
    this._frameEma = 16.6;
    this._simEma = 0;
    this._renderEma = 0;
    this._samples = [];
    this._predicted = 16.6;
    this._slope = 0;
    this._heapRatio = 0;
    this._plan = { ...LEVELS[0] };
  }

  get plan() { return this._plan; }
  get predicted() { return this._predicted; }
  get frameEma() { return this._frameEma; }
  get simEma() { return this._simEma; }

  // 每幀開頭呼叫；回傳本幀降載計畫（沿用同一物件，避免 GC）。
  beginFrame(now, frameMs, heap) {
    this.frames++;
    const f = Number.isFinite(frameMs) ? Math.min(frameMs, 1000) : 16.6;
    const a = 0.12;
    this._frameEma += (f - this._frameEma) * a;
    this._samples.push(f);
    if (this._samples.length > this.window) this._samples.shift();
    // 最小平方法斜率（ms/幀），外推 horizon 幀。
    const n = this._samples.length;
    if (n >= 8) {
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < n; i++) {
        sx += i; sy += this._samples[i]; sxx += i * i; sxy += i * this._samples[i];
      }
      const denom = n * sxx - sx * sx;
      this._slope = denom !== 0 ? (n * sxy - sx * sy) / denom : 0;
      if (!Number.isFinite(this._slope)) this._slope = 0;
    } else {
      this._slope = 0;
    }
    this._predicted = Math.max(0, this._frameEma + Math.max(0, this._slope) * this.horizon);

    // 堆積守衛：Chrome 才有 performance.memory；測試可直接傳 heap={used,limit}。
    const mem = heap || (typeof globalThis !== 'undefined' && globalThis.performance && globalThis.performance.memory);
    this._heapRatio = mem && mem.jsHeapSizeLimit > 0 ? mem.usedJSHeapSize / mem.jsHeapSizeLimit : 0;

    if (!this.enabled) {
      this._applyLevel(0);
      return this._plan;
    }
    // 硬觸發（單幀尖刺／堆積超限）：保命優先，立即跳級。
    // 軟觸發（預測／EMA 趨勢）：逐級上升、每級連續確認 upConfirm 幀，
    // 單幀預測抖動不再讓全城忽快忽慢、載具忽顯忽藏。
    let hard = 0, soft = 0;
    if (this.frames > this.warmupFrames) {
      for (let lv = 4; lv >= 1; lv--) {
        if (f >= this.spikeFuse[lv] || this._heapRatio >= this.heapUp[lv]) { hard = lv; break; }
      }
      for (let lv = 4; lv >= 1; lv--) {
        if (this._predicted >= this.upPredicted[lv] ||
            this._frameEma >= this.upFrameEma[lv] ||
            this._simEma >= this.upSimEma[lv]) { soft = lv; break; }
      }
    } else if (this._heapRatio >= this.heapUp[4]) {
      hard = 4;
    }
    const target = Math.max(hard, soft);
    if (hard > this.level) {
      this._applyLevel(hard);
      this.goodStreak = 0;
      this._upTarget = 0;
      this._upStreak = 0;
    } else if (target > this.level) {
      if (this._upTarget > 0 && target >= this._upTarget) this._upStreak++;
      else { this._upTarget = target; this._upStreak = 1; }
      if (this._upStreak >= this.upConfirm) {
        this._applyLevel(this.level + 1);
        this.goodStreak = 0;
        this._upStreak = 0;
      }
    } else if (target < this.level) {
      // 只有「預測值」回到遲滯線以下才累積恢復；尖刺/堆積觸發的不自動降級。
      const calm = this._predicted <= this.downPredicted[this.level] && f < this.spikeFuse[this.level];
      this.goodStreak = calm ? this.goodStreak + 1 : 0;
      this._upTarget = 0;
      this._upStreak = 0;
      if (this.goodStreak >= this.recoverFrames) {
        this._applyLevel(this.level - 1);
        this.goodStreak = 0;
      }
    } else {
      this.goodStreak = target === 0 ? this.recoverFrames : 0;
      this._upTarget = 0;
      this._upStreak = 0;
    }
    return this._plan;
  }

  // 模擬段結束：回報本幀實際步數與耗時（只做觀測，不改模擬）。
  noteSim(stepsUsed, simMs) {
    if (Number.isFinite(simMs)) this._simEma += (Math.min(simMs, 1000) - this._simEma) * 0.08;
    this.cappedStreak = stepsUsed >= this._plan.steps ? this.cappedStreak + 1 : 0;
  }

  // 繪圖段結束：回傳 CPU 耗時。
  noteRender(renderMs) {
    if (Number.isFinite(renderMs)) this._renderEma += (Math.min(renderMs, 1000) - this._renderEma) * 0.1;
  }

  // 狀態列後綴：平時空字串，介入時說明等級與原因。
  statusSuffix() {
    if (this.level <= 0) return '';
    const p = this._plan;
    const sheds = [];
    if (p.budget < 100) sheds.push('人車≤' + p.budget);
    if (this.level >= 2) sheds.push('凍結動畫＋軍隊限顯');
    if (p.deferSave) sheds.push('暫緩存檔');
    if (p.pixelRatio) sheds.push('降解析');
    if (p.steps < 8) sheds.push('慢動作×' + (8 / p.steps >= 2 ? (8 / p.steps).toFixed(0) : (8 / p.steps).toFixed(1)));
    return ' · 效能攔截 L' + this.level + this._plan.name + '（預測' + this._predicted.toFixed(0) + 'ms' +
      (sheds.length ? '，' + sheds.join('／') : '') + '）';
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!this.enabled) { this._applyLevel(0); this.goodStreak = this.recoverFrames; this._upTarget = 0; this._upStreak = 0; }
  }

  _applyLevel(lv) {
    this.level = Math.max(0, Math.min(4, lv));
    Object.assign(this._plan, LEVELS[this.level]);
  }
}
