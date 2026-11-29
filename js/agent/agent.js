import { compareSailings, SORTS, validate } from './query.js?v=6';
import { FOLLOW_RE, hints, merge } from './rules.js?v=4';
import { IntentRanker } from '../nl/nl.js?v=4';

const DEFAULT_FIELDS = ['origin', 'destination', 'equipment', 'quantity', 'departureFrom', 'departureTo', 'arriveBy', 'currency', 'directOnly', 'sort'];
const labels = { origin: '출발항', destination: '도착항', equipment: '컨테이너', quantity: '수량', departureFrom: '출항 시작일', departureTo: '출항 종료일', arriveBy: '도착 마감일', currency: '통화', directOnly: '직항 제한', sort: '정렬' };
const describe = spec => Object.entries(spec).map(([key, value]) => `${labels[key]} ${key === 'sort' ? SORTS[value] : key === 'directOnly' ? (value ? '적용' : '해제') : value || '지정 없음'}`).join(' · ');
const intentPatch = key => key === 'direct' || key === 'all' ? { directOnly: key === 'direct' } : { sort: key };
export const intentLabels = { ...SORTS, direct: '직항만', all: '환적 포함' };
const preference = 'gapcoding-freight:llm';

export class Agent {
  constructor(update) {
    this.update = update;
    this.llm = { state: 'off' };
    this.intent = new IntentRanker(update);
    this.seq = 0;
    this.pending = new Map();
  }

  startLLM() {
    if (this.worker) return;
    if (!navigator.gpu) { this.workerError('이 브라우저에서 WebGPU를 사용할 수 없습니다.'); return; }
    this.llm = { state: 'loading' }; this.update();
    try {
      this.worker = new Worker(new URL('./llm.worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }) => this.onWorker(data);
      this.worker.onerror = event => this.workerError(event.message || '모델 워커를 시작하지 못했습니다.');
      this.worker.postMessage({ type: 'init' });
    } catch (error) { this.workerError(error.message); }
  }

  restoreLLM() {
    try { if (navigator.gpu && localStorage.getItem(preference) === 'on') this.startLLM(); } catch { /* 저장 공간이 제한된 브라우저 */ }
  }

  onWorker(message) {
    if (message.type === 'progress') { this.llm.progress = Math.floor(message.done / message.total * 100); this.update(); }
    if (message.type === 'ready') {
      this.llm = { state: 'ready', device: message.device, dtype: message.dtype };
      try { localStorage.setItem(preference, 'on'); } catch { /* 다음 방문은 수동 실행 */ }
      this.update();
    }
    const request = this.pending.get(message.id);
    if (request) {
      clearTimeout(request.timer);
      this.pending.delete(message.id);
      if (message.type === 'filled') request.resolve(message);
      else request.reject(new Error(message.message));
    } else if (message.type === 'error' && !message.id) this.workerError(message.message);
  }

  workerError(error) {
    this.worker?.terminate(); this.worker = null;
    this.llm = { state: 'error', error };
    try { localStorage.removeItem(preference); } catch { /* 저장 공간이 제한된 브라우저 */ }
    for (const request of this.pending.values()) { clearTimeout(request.timer); request.reject(new Error(error)); }
    this.pending.clear();
    this.update();
  }

  askLLM(question, fixed, need, today) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('모델 응답 시간이 초과됐습니다.')); }, 15_000);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ type: 'fill', id, question, cond: JSON.stringify(fixed), need, today });
    });
  }

  async run(text, data, previous, today, forcedIntent) {
    const steps = [];
    const { values: fixed, issues, masked } = hints(text, data, today);
    if (issues.length) return { error: issues.join(' ') };
    const hasRules = Object.keys(fixed).length > 0;
    if (FOLLOW_RE.test(text)) steps.push('현재 화면의 항로와 비교 조건을 이어받았습니다.');
    if (hasRules) steps.push(`문장에서 확인한 조건 · ${describe(fixed)}`);
    if (!hasRules && !forcedIntent && this.intent.state === 'loading') await this.intent.ready;

    let ranked, proposed = forcedIntent ? intentPatch(forcedIntent) : {};
    if (forcedIntent) steps.push(`사용자 선택 · ${intentLabels[forcedIntent]}`);
    if (!forcedIntent && this.intent.state === 'ready') {
      try {
        ranked = await this.intent.rank(masked);
        if (ranked) {
          const { best, margin, ms, accepted } = ranked;
          steps.push(`임베딩 · ${intentLabels[best.key]} ${best.score.toFixed(3)} · 후보 차이 ${margin.toFixed(3)} · ${ms}ms`);
          if (accepted && !hasRules) proposed = intentPatch(best.key);
        }
      } catch { steps.push('문장 유사도 처리가 제한 시간을 넘겼습니다.'); }
    }
    const unresolved = DEFAULT_FIELDS.filter(key => !Object.hasOwn(fixed, key));
    const partialQuery = Object.keys(fixed).length > 0 && /항로|출항|선적|도착|납품|마감|컨테이너|비교/.test(text);
    if (unresolved.length && !Object.keys(proposed).length && this.llm.state === 'ready' && (!Object.keys(fixed).length || partialQuery)) {
      try {
        const inference = await this.askLLM(text, fixed, unresolved, today);
        proposed = inference.args;
        if (Object.keys(proposed).length) steps.push(`LLM 보완 · ${describe(proposed)} · ${inference.tokens}토큰 · ${inference.ms}ms`);
      } catch { steps.push('LLM 처리가 끝나지 않았습니다.'); }
    }
    if (!hasRules && !Object.keys(proposed).length) return { steps, candidates: ranked?.candidates, error: ranked ? '비교 의도가 분명하지 않습니다. 후보를 선택하거나 조건을 직접 입력하세요.' : '비교 조건을 찾지 못했습니다. 항로, 출항일, 도착 마감, 직항 여부 또는 정렬 기준을 입력해 주세요.' };

    const spec = merge(previous, proposed, fixed);
    const error = validate(spec, data, today);
    if (error) return { error, steps };
    if (Object.keys(proposed).some(key => !['sort', 'directOnly'].includes(key))) {
      return { review: spec, steps: [...steps, '화면에 채워진 조건을 확인한 뒤 운임·항차 비교를 눌러 주세요.'] };
    }
    const result = compareSailings(data, spec, today);
    steps.push(`적용 조건 · ${describe(spec)}`, `견적 비교 · 검토 ${result.routeCount}건 · 표시 ${result.rows.length}건 · 제외 ${result.excluded.length}건`);
    return { spec, result, steps };
  }
}
