import { addDays, isDate } from '../data.js';

export const FOLLOW_RE = /^(?:그럼|그러면|여기서|그중|그 중)|직항만|환적도|마감(?:을|일까지)?\s*(?:바꿔|변경)|(?:더|가장)\s*(?:빠른|저렴한)|(?:수량|통화).{0,14}(?:바꿔|변경)/i;
const ALIASES = {
  KRPUS: ['busan', 'pusan'], KRINC: ['incheon'], KRKAN: ['gwangyang'],
  USLAX: ['로스 엔젤레스', '로스앤젤리스', 'los angeles', '엘에이', 'LA'], USLGB: ['long beach'], USNYC: ['new york', 'NYC'],
  SGSIN: ['singapore'], JPTYO: ['동경', 'tokyo'], VNSGN: ['호치민', 'saigon', 'ho chi minh city'],
  NLRTM: ['rotterdam'], DEHAM: ['hamburg']
};
const kNumber = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const PORT_PREFIXES = new Set(['KR', 'US', 'JP', 'CN', 'SG', 'VN', 'HK', 'TW', 'CA', 'AU', 'MY', 'TH', 'ID', 'PH', 'AE', 'IN', 'NL', 'DE', 'GB', 'BE', 'FR', 'IT', 'ES', 'MX']);

function portMatches(text, ports) {
  const found = [];
  for (const [code, name] of ports) {
    for (const alias of new Set([code, name, ...(ALIASES[code] || [])])) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const token = /^[a-z]/i.test(alias) ? `(?:^|[^A-Za-z0-9])(${escaped})(?![A-Za-z0-9])` : `(${escaped})`;
      for (const m of text.matchAll(new RegExp(token, 'gi'))) {
        const start = m.index + m[0].length - m[1].length;
        found.push({ code, start, end: start + m[1].length });
      }
    }
  }
  const ordered = found.sort((a, b) => a.start - b.start || b.end - a.end);
  return ordered.filter((m, i) => !i || m.start >= ordered[i - 1].end);
}

function futureDate(year, month, day, today) {
  const make = y => `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (year) return make(Number(year));
  const y = Number(today.slice(0, 4));
  const d = make(y);
  return d < today ? make(y + 1) : d;
}

function datesIn(text, today) {
  return Array.from(text.matchAll(/(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})|(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일)/g), m => ({
    day: futureDate(m[1] || m[4], m[2] || m[5], m[3] || m[6], today), index: m.index, end: m.index + m[0].length
  }));
}

function monthBounds(text, today) {
  const m = text.match(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(?:중(?:에)?|안에|출항)/);
  const next = /다음\s*달|익월/.test(text), current = /이번\s*달|이달/.test(text);
  const y = Number(today.slice(0, 4)), currentMonth = Number(today.slice(5, 7));
  if (!m && !next && !current) return null;
  const month = m ? Number(m[2]) : next ? currentMonth + 1 : currentMonth;
  if (m && (month < 1 || month > 12)) return [];
  const year = m?.[1] ? Number(m[1]) : y + (m && month < currentMonth ? 1 : 0);
  const first = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return [first, last];
}

export function hints(text, data, today) {
  const values = {}, issues = [];
  const ports = portMatches(text, new Map([...data.origins, ...data.destinations]));
  for (const port of ports) {
    const after = text.slice(port.end, port.end + 9);
    if (/^\s*(?:에서|발|출발|→|->)/.test(after)) {
      if (data.origins.has(port.code)) values.origin = port.code;
      else issues.push(`${port.code} 출발 기준의 항차가 현재 데이터에 없습니다.`);
    }
    if (/^\s*(?:로|으로|행|도착)/.test(after) && values.origin !== port.code) {
      if (data.destinations.has(port.code)) values.destination = port.code;
      else issues.push(`${port.code} 도착 기준의 항차가 현재 데이터에 없습니다.`);
    }
  }
  if (ports.length >= 2) {
    if (!values.origin && data.origins.has(ports[0].code)) values.origin = ports[0].code;
    if (!values.destination && data.destinations.has(ports[1].code)) values.destination = ports[1].code;
  }
  if (ports.length === 1 && !values.origin && !values.destination) {
    const [{ code }] = ports;
    if (data.origins.has(code) && !data.destinations.has(code)) values.origin = code;
    if (data.destinations.has(code) && !data.origins.has(code)) values.destination = code;
  }
  for (const code of new Set(text.match(/\b[A-Z]{2}[A-Z2-9]{3}\b/g) || [])) {
    if (PORT_PREFIXES.has(code.slice(0, 2)) && !data.origins.has(code) && !data.destinations.has(code)) issues.push(`${code} 항만이 현재 데이터에 없습니다.`);
  }
  const explicitRoute = /(?:에서|발)\s+.+(?:로|으로|행)(?=\s|[,.)]|$)|→|->/.test(text);
  if (explicitRoute && ports.length < 2 && !issues.length) issues.push('입력한 항로를 데이터에서 찾을 수 없습니다. 출발항과 도착항을 확인하세요.');

  const eq = text.match(/\b(20\s*(?:GP|FT)|40\s*(?:HC|HQ|GP|RF|FT)|45\s*HC)\b|\b(20|40)\s*피트|\b(40)\s*하이큐브/i);
  if (eq) {
    const type = eq[1]?.toUpperCase().replace(/\s/g, '').replace('FT', 'GP').replace('HQ', 'HC') || (eq[2] ? `${eq[2]}GP` : '40HC');
    if (data.equipment.includes(type)) values.equipment = type;
    else issues.push(`${type} 컨테이너 견적이 현재 데이터에 없습니다.`);
  }
  const qty = text.match(/(?:^|[^\d])(-?\d{1,5}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:대|개|기)(?=\s|[.,!?]|의|로|를|만|$)/);
  if (qty) values.quantity = kNumber[qty[1]] || Number(qty[1]);
  const money = text.match(/\b(USD|KRW|EUR|JPY|CNY|HKD|GBP)\b|달러|원화|유로|엔화|위안화/i);
  if (money) {
    const code = money[1]?.toUpperCase() || { 달러: 'USD', 원화: 'KRW', 유로: 'EUR', 엔화: 'JPY', 위안화: 'CNY' }[money[0]];
    if (!data.currencies.includes(code)) issues.push(`${code} 견적이 현재 데이터에 없습니다.`);
    else values.currency = code;
  }

  if (/전체\s*항차|환적(?:도|까지|포함)|직항\s*해제/i.test(text)) values.directOnly = false;
  else if (/직항\s*(?:만|편|위주|으로)|무환적|direct\s+only/i.test(text)) values.directOnly = true;
  if (/최저|저렴|(?:총?운임|비용|가격).{0,9}(?:낮|최소)|낮은\s*순|cheapest/i.test(text)) values.sort = 'cost';
  if (/가장\s*빠른|(?:도착|납기).{0,12}(?:빠|우선)|빠른\s*순|최단|fastest/i.test(text)) values.sort = 'eta';
  if (/출항.{0,8}(?:빠른\s*순|임박한\s*순|순서)/.test(text)) values.sort = 'etd';
  if (/마감\s*(?:없이|없애|해제|제거)|도착\s*기한\s*해제/.test(text)) values.arriveBy = '';

  const dates = datesIn(text, today);
  if (dates.some(x => !isDate(x.day))) issues.push('입력한 날짜를 확인하세요. YYYY-MM-DD 형식을 사용할 수 있습니다.');
  const valid = dates.filter(x => isDate(x.day));
  const arrival = valid.find(x => /도착\s*(?:마감|기한|목표)?\s*(?:을|를|은|일은)?\s*$|마감(?:일)?\s*(?:을|를|은)?\s*$/.test(text.slice(Math.max(0, x.index - 15), x.index)) || /^\s*(?:까지|이내|이전)\s*(?:도착|납품)/.test(text.slice(x.end)));
  if (arrival) values.arriveBy = arrival.day;
  if (/다음\s*주\s*(?:출항|선적)|이번\s*주\s*(?:출항|선적)/.test(text)) {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const monday = addDays(today, -((weekday + 6) % 7) + (/다음\s*주/.test(text) ? 7 : 0));
    values.departureFrom = monday < today ? today : monday;
    values.departureTo = addDays(monday, 6);
  }
  const month = monthBounds(text, today);
  if (month?.length === 0) issues.push('출항 월을 확인하세요. 1월부터 12월까지 입력할 수 있습니다.');
  if (month?.length) [values.departureFrom, values.departureTo] = month;
  const departure = valid.filter(x => x !== arrival);
  if (departure.length >= 2 && /출항|선적|부터|~/.test(text)) {
    values.departureFrom = departure[0].day;
    values.departureTo = departure[1].day;
  } else if (departure.length === 1 && /출항|선적/.test(text)) {
    values.departureFrom = departure[0].day;
    values.departureTo = departure[0].day;
  }
  const spans = [...ports, ...valid.map(date => ({ start: date.index, end: date.end }))];
  const masked = spans.sort((a, b) => b.start - a.start).reduce((value, span) => `${value.slice(0, span.start)}◇${value.slice(span.end)}`, text);
  return { values, issues, masked };
}

// WMS 에이전트와 같은 우선순위로 확정 조건을 마지막에 적용한다.
export function merge(previous, model, confirmed) {
  return { ...previous, ...model, ...confirmed };
}
