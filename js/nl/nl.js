const BANK = [
  { key: 'cost', examples: ['가장 저렴한 총운임으로 보여줘', '운임 비용이 적게 드는 쪽으로', '가격이 부담 적은 배를 골라줘'] },
  { key: 'eta', examples: ['고객에게 빨리 도착하는 항차', '제일 빨리 목적항에 닿는 배', '우선 납기가 짧은 쪽으로'] },
  { key: 'etd', examples: ['출항하는 날짜가 제일 이른 항차', '먼저 떠나는 순서로', '출발 임박한 항차 먼저 보여줘'] },
  { key: 'direct', examples: ['중간에 갈아타지 않는 배만', '경유 없이 가는 선박만 검색해줘', '다른 항구에서 환적하지 않고 곧바로 가는 항차'] },
  { key: 'all', examples: ['중간 항구를 거치는 항차도 표시해줘', '환적 고려해서 모든 배를 같이 보여줘', '경유하는 편도 모두 열어줘'] }
];

export class IntentRanker {
  constructor(update) { this.update = update; this.seq = 0; this.pending = new Map(); this.state = 'off'; }

  start() {
    if (this.worker) return this.ready;
    this.state = 'loading';
    this.ready = new Promise(resolve => { this.finish = resolve; });
    this.loadTimer = setTimeout(() => this.fail('임베딩 모델 준비 시간이 초과됐습니다.'), 120_000);
    this.update();
    try {
      this.worker = new Worker(new URL('./embed.worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = async ({ data }) => {
        if (data.type === 'progress') { this.progress = Math.round(data.done / data.total * 100); this.update(); }
        if (data.type === 'ready') {
          try {
            this.bank = await this.embed(BANK.flatMap(b => b.examples));
            clearTimeout(this.loadTimer);
            this.state = 'ready'; this.update(); this.finish(true);
          } catch (error) { this.fail(error.message); }
        }
        const request = this.pending.get(data.id);
        if (request) {
          clearTimeout(request.timer);
          this.pending.delete(data.id);
          if (data.type === 'vectors') request.resolve(data.vectors);
          else request.reject(new Error(data.message));
        } else if (data.type === 'error' && !data.id) this.fail(data.message);
      };
      this.worker.onerror = () => this.fail('모델 파일을 불러오지 못했습니다.');
      this.worker.postMessage({ type: 'init' });
    } catch (error) { this.fail(error.message); }
    return this.ready;
  }

  fail(message) {
    clearTimeout(this.loadTimer);
    this.worker?.terminate(); this.worker = null;
    this.state = 'error'; this.error = message; this.progress = null;
    this.finish?.(false);
    for (const request of this.pending.values()) { clearTimeout(request.timer); request.reject(new Error(message)); }
    this.pending.clear();
    this.update();
  }

  embed(texts) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('문장 유사도 분석 시간이 초과됐습니다.')); }, 15_000);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ type: 'embed', id, texts });
    });
  }

  async rank(text) {
    if (this.state !== 'ready') return null;
    const started = performance.now();
    const [vector] = await this.embed([text]);
    let offset = 0;
    const scores = BANK.map(({ key, examples }) => {
      const score = Math.max(...examples.map(() => {
        const target = this.bank[offset++];
        return vector.reduce((sum, value, i) => sum + value * target[i], 0);
      }));
      return { key, score };
    }).sort((a, b) => b.score - a.score);
    const [top, second] = scores;
    const margin = top.score - second.score;
    return { best: top, candidates: scores.slice(0, 3), margin, accepted: top.score >= 0.75 && margin >= 0.02, ms: Math.round(performance.now() - started) };
  }
}
