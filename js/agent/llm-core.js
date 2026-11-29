import { isDate } from '../data.js';

const enumProp = (values, description) => ({ type: 'string', enum: values, description });
const PROPS = {
  origin: { type: 'string', description: '명시된 출발항의 5자리 UN/LOCODE' },
  destination: { type: 'string', description: '명시된 도착항의 5자리 UN/LOCODE' },
  equipment: enumProp(['20GP', '40GP', '40HC', '40RF', '45HC'], '명시된 컨테이너 규격'),
  quantity: { type: 'integer', description: '명시된 컨테이너 대수' },
  departureFrom: { type: 'string', description: '명시된 출항 시작일 YYYY-MM-DD' },
  departureTo: { type: 'string', description: '명시된 출항 종료일 YYYY-MM-DD' },
  arriveBy: { type: 'string', description: '명시된 도착 마감일 YYYY-MM-DD' },
  currency: { type: 'string', description: '명시된 ISO 4217 비교 통화' },
  directOnly: { type: 'boolean', description: '직항 제한이 명시된 경우에만 반영' },
  sort: enumProp(['cost', 'eta', 'etd'], '총운임 낮은 순 cost, 도착 빠른 순 eta, 출항 빠른 순 etd')
};

const SYS = `너는 해상 견적 비교 검색의 조건 해석기다. compare_sailings 도구를 한 번 호출해 사용자가 명시한 검색 조건만 채운다.
[확정 조건]의 값은 수정하지 않는다. 생략된 조건이나 견적 금액, 선박 일정, 항만 코드의 근거 없는 추측을 하지 않는다.
출항을 묻는 날짜는 미래 기준이다. 식별할 수 있는 항만이나 날짜만 반환한다. 정보가 없으면 빈 인수로 호출한다.`;

export function toolsFor(need) {
  const properties = {};
  for (const k of need) if (PROPS[k]) properties[k] = PROPS[k];
  return [{ type: 'function', function: { name: 'compare_sailings', description: '명시된 해상 견적 비교 조건', parameters: { type: 'object', properties } } }];
}

export function messagesFor(question, cond, today) {
  return [{ role: 'system', content: `${SYS}\n오늘은 ${today}이다.` }, { role: 'user', content: `${question}\n[확정 조건] ${cond}` }];
}

// WMS 워커에서 처리하는 JSON 및 Qwen 도구 호출 형식을 모두 유지한다.
export function parse(gen) {
  const m = gen.match(/<tool_call>([\s\S]*?)(<\/tool_call>|$)/);
  if (!m) return null;
  const body = m[1].trim();
  if (body.startsWith('{')) {
    try { const j = JSON.parse(body); return j.name === 'compare_sailings' ? j.arguments : null; } catch { return null; }
  }
  if (!/^<function=compare_sailings>/.test(body)) return null;
  const args = {};
  for (const p of body.matchAll(/<parameter=(\w+)>\s*([\s\S]*?)\s*<\/parameter>/g)) args[p[1]] = /^\d+$/.test(p[2]) ? Number(p[2]) : p[2];
  return args;
}

export function clean(args, need) {
  const out = {};
  for (const key of need) {
    if (!args || !Object.hasOwn(PROPS, key) || !Object.hasOwn(args, key)) continue;
    const value = args[key];
    const prop = PROPS[key];
    if (prop.enum && prop.enum.includes(value)) out[key] = value;
    if (key === 'quantity' && Number.isInteger(value) && value > 0 && value <= 999) out[key] = value;
    if (key === 'directOnly' && [true, false, 'true', 'false'].includes(value)) out[key] = value === true || value === 'true';
    if (['origin', 'destination'].includes(key) && typeof value === 'string' && /^[A-Z]{2}[A-Z2-9]{3}$/.test(value)) out[key] = value;
    if (key === 'currency' && typeof value === 'string' && /^[A-Z]{3}$/.test(value)) out[key] = value;
    if (['departureFrom', 'departureTo', 'arriveBy'].includes(key) && isDate(value)) out[key] = value;
  }
  return out;
}
