const DAY = 86_400_000;
export const PORT_NAMES = {
  KRPUS: '부산', KRINC: '인천', KRPYT: '평택', KRULS: '울산', KRKAN: '광양',
  USLAX: '로스앤젤레스', USLGB: '롱비치', USOAK: '오클랜드', USNYC: '뉴욕',
  NLRTM: '로테르담', DEHAM: '함부르크', SGSIN: '싱가포르', JPTYO: '도쿄', VNSGN: '호찌민'
};
export const EQUIPMENT = new Set(['20GP', '40GP', '40HC', '40RF', '45HC']);
export const DEMO_ROUTES = [
  { origin: 'KRPUS', destination: 'USLAX', deadline: 29, region: '미주', icon: 'coins', purpose: '비용과 납기 비교' },
  { origin: 'KRINC', destination: 'JPTYO', deadline: 11, region: '동북아', icon: 'timer', purpose: '가까운 납기 맞추기', transit: 4, base: 490 },
  { origin: 'KRPUS', destination: 'SGSIN', deadline: 21, region: '동남아', icon: 'ship', purpose: '직항과 환적 비교', transit: 9, base: 800 },
  { origin: 'KRPUS', destination: 'NLRTM', deadline: 49, region: '유럽', icon: 'flag', purpose: '장거리 견적 비교', transit: 34, base: 2270 },
  { origin: 'KRPUS', destination: 'USLGB', deadline: 31, transit: 15, base: 1900 },
  { origin: 'KRPUS', destination: 'USNYC', deadline: 47, transit: 28, base: 2590 },
  { origin: 'KRINC', destination: 'VNSGN', deadline: 23, transit: 10, base: 710 },
  { origin: 'KRKAN', destination: 'DEHAM', deadline: 54, transit: 37, base: 2520 }
];

export function demoRoute(origin, destination) {
  return DEMO_ROUTES.find(route => route.origin === origin && route.destination === destination);
}
export const COLUMNS = [
  'id', 'carrier', 'service', 'voyage', 'origin', 'origin_name', 'destination', 'destination_name', 'equipment',
  'etd', 'eta', 'cutoff', 'transshipments', 'currency', 'base', 'surcharges', 'port_fees', 'scope',
  'valid_from', 'valid_to', 'source', 'source_url'
];
const OPTIONAL = new Set(['service', 'voyage', 'origin_name', 'destination_name', 'cutoff', 'source_url']);
const validPorts = /^[A-Z]{2}[A-Z2-9]{3}$/;
const currencies = new Set(Intl.supportedValuesOf('currency'));
const moneyFormats = new Map();

export function koreaToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = type => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value && value >= '1900-01-01';
}

export function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + DAY * days).toISOString().slice(0, 10);
}

export function dayDiff(a, b) {
  return (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY;
}

function currencyFormat(code) {
  if (!moneyFormats.has(code)) moneyFormats.set(code, new Intl.NumberFormat('ko-KR', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }));
  return moneyFormats.get(code);
}

export function fromMinor(amount, code) {
  return amount / 10 ** currencyFormat(code).resolvedOptions().maximumFractionDigits;
}

export function formatMoney(amount, code) {
  if (amount == null) return '금액 확인 필요';
  return currencyFormat(code).format(fromMinor(amount, code));
}

function parseAmount(text, code, name) {
  if (!text) return null;
  const scale = currencyFormat(code).resolvedOptions().maximumFractionDigits;
  const value = Number(text);
  if (!/^\d+(?:\.\d+)?$/.test(text) || (text.split('.')[1]?.length || 0) > scale || value > 1_000_000_000) {
    throw new Error(`${name} 금액을 확인하세요. 통화의 소수 자릿수에 맞춰 숫자만 입력합니다.`);
  }
  return Math.round(value * 10 ** scale);
}

function parseCsv(text) {
  const records = [];
  let row = [], field = '', quoted = false, closed = false, line = 1, rowLine = 1;
  const finishField = () => { row.push(field.trim()); field = ''; closed = false; };
  const finishRow = () => {
    finishField();
    if (row.some(Boolean)) records.push({ line: rowLine, cells: row });
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') { quoted = false; closed = true; }
      else { field += ch; if (ch === '\n') line += 1; }
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      if (ch === ',') finishField();
      else {
        if (ch === '\r' && text[i + 1] === '\n') i += 1;
        finishRow(); line += 1; rowLine = line;
      }
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed || ch === '"') throw new Error(`${line}행의 큰따옴표를 확인하세요.`);
    else field += ch;
  }
  if (quoted) throw new Error(`${rowLine}행의 큰따옴표가 닫히지 않았습니다.`);
  finishRow();
  return records;
}

function normalizeRow(row) {
  const r = { ...row };
  for (const key of ['origin', 'destination', 'equipment', 'currency']) r[key] = r[key].toUpperCase();
  r.scope = r.scope.toLowerCase();
  if (!r.id || !r.carrier || !r.source) throw new Error('id, carrier, source가 필요합니다.');
  if (!validPorts.test(r.origin) || !validPorts.test(r.destination) || r.origin === r.destination) throw new Error('서로 다른 출발항과 도착항의 5자리 UN/LOCODE가 필요합니다.');
  if (!EQUIPMENT.has(r.equipment)) throw new Error('컨테이너는 20GP, 40GP, 40HC, 40RF, 45HC 중 하나여야 합니다.');
  if (!isDate(r.etd) || !isDate(r.eta) || r.etd > r.eta) throw new Error('ETD·ETA는 YYYY-MM-DD 형식이며 ETA는 ETD와 같거나 뒤여야 합니다.');
  if (r.cutoff && (!isDate(r.cutoff) || r.cutoff > r.etd)) throw new Error('반입 마감일은 YYYY-MM-DD 형식이며 ETD 이전 또는 당일이어야 합니다.');
  if (!/^\d{1,2}$/.test(r.transshipments)) throw new Error('환적 횟수에는 0~99를 입력하세요.');
  if (!currencies.has(r.currency)) throw new Error('USD, KRW 등 유효한 통화 코드가 필요합니다.');
  if (!['port_to_port', 'base_only', 'unknown'].includes(r.scope)) throw new Error('scope는 port_to_port, base_only, unknown 중 하나여야 합니다.');
  const scheduleOnly = r.scope === 'unknown' && !r.valid_from && !r.valid_to && !r.base && !r.surcharges && !r.port_fees;
  if (!scheduleOnly && (!isDate(r.valid_from) || !isDate(r.valid_to) || r.valid_from > r.valid_to)) throw new Error('견적 유효 시작일과 종료일을 확인하세요.');
  if (r.source_url) {
    let parsed;
    try { parsed = new URL(r.source_url); } catch { throw new Error('출처 URL 형식이 올바르지 않습니다.'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('출처 URL에는 인증 정보가 없는 HTTPS 주소를 사용하세요.');
    r.source_url = parsed.href;
  }
  r.transshipments = Number(r.transshipments);
  for (const key of ['base', 'surcharges', 'port_fees']) r[key] = parseAmount(r[key], r.currency, key);
  r.origin_name ||= PORT_NAMES[r.origin] || r.origin;
  r.destination_name ||= PORT_NAMES[r.destination] || r.destination;
  return r;
}

export function parseQuotes(text) {
  const [header, ...records] = parseCsv(text.replace(/^\uFEFF/, ''));
  if (!header || !records.length) throw new Error('헤더 다음에 항차·견적 데이터가 한 줄 이상 필요합니다.');
  const keys = header.cells.map(name => name.toLowerCase());
  if (new Set(keys).size !== keys.length) throw new Error('CSV 열 이름이 중복됐습니다.');
  const missing = COLUMNS.filter(k => !OPTIONAL.has(k) && !keys.includes(k));
  if (missing.length) throw new Error(`필수 열이 없습니다. ${missing.join(', ')}`);
  if (records.length > 5000) throw new Error('한 번에 최대 5,000건까지 열 수 있습니다.');
  const ids = new Set();
  return records.map(({ line, cells }) => {
    try {
      if (cells.length !== keys.length) throw new Error('열 개수가 헤더와 다릅니다.');
      const raw = Object.fromEntries(COLUMNS.map(name => [name, cells[keys.indexOf(name)] ?? '']));
      const row = normalizeRow(raw);
      if (ids.has(row.id)) throw new Error('같은 id가 이미 있습니다.');
      ids.add(row.id);
      return row;
    } catch (error) { throw new Error(`${line}행 · ${error.message}`); }
  });
}

export function csvCell(value) {
  const text = typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? `'${value}` : String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

export function makeCsv(columns, rows) {
  return '\uFEFF' + [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function sampleFile(today) {
  const d = n => addDays(today, n);
  const common = { origin: 'KRPUS', destination: 'USLAX', equipment: '40HC', currency: 'USD', scope: 'port_to_port', valid_from: d(-2), valid_to: d(17), source: '시연용 가상 견적·항차' };
  const spec = [
    { id: 'FD-101', carrier: 'Pacific Gate', service: 'TP1', voyage: 'PG101E', etd: d(5), eta: d(19), cutoff: d(3), transshipments: 0, base: 2270, surcharges: 285, port_fees: 145 },
    { id: 'FD-102', carrier: 'Hansea Lines', service: 'KX2', voyage: 'HS204E', etd: d(7), eta: d(25), cutoff: d(5), transshipments: 1, base: 1710, surcharges: 230, port_fees: 160 },
    { id: 'FD-103', carrier: 'Blue Meridian', service: 'PA3', voyage: 'BM313E', etd: d(9), eta: d(23), cutoff: d(7), transshipments: 0, base: 1920, surcharges: 300, port_fees: 160 },
    { id: 'FD-104', carrier: 'Northstar Ocean', service: 'PN4', voyage: 'NO417E', etd: d(10), eta: d(30), cutoff: d(8), transshipments: 1, base: 1940, surcharges: 270, port_fees: 140 },
    { id: 'FD-105', carrier: 'Hansea Lines', service: 'KP5', voyage: 'HS521E', etd: d(12), eta: d(28), cutoff: d(10), transshipments: 0, base: 2045, surcharges: 235, port_fees: 140 },
    { id: 'FD-106', carrier: 'Pacific Gate', service: 'TP2', voyage: 'PG119E', etd: d(14), eta: d(34), cutoff: d(12), transshipments: 1, base: 1630, surcharges: 240, port_fees: 140 },
    { id: 'FD-107', carrier: 'Blue Meridian', service: 'PA4', voyage: 'BM329E', etd: d(12), eta: d(27), cutoff: d(10), transshipments: 0, base: 1560, surcharges: 220, port_fees: 140, valid_from: d(-8), valid_to: d(-1) },
    { id: 'FD-108', carrier: 'Northstar Ocean', service: 'PN2', voyage: 'NO209E', etd: d(8), eta: d(22), cutoff: d(6), transshipments: 0, base: 1770, surcharges: '', port_fees: 150 },
    { id: 'FD-109', carrier: 'Hansea Lines', service: 'IN2', voyage: 'HS201E', origin: 'KRINC', etd: d(8), eta: d(27), cutoff: d(6), transshipments: 1, base: 1890, surcharges: 260, port_fees: 150 },
    { id: 'FD-110', carrier: 'Pacific Gate', service: 'TPX', voyage: 'PG120E', destination: 'USLGB', etd: d(6), eta: d(21), cutoff: d(4), transshipments: 0, base: 2150, surcharges: 235, port_fees: 140 },
    { id: 'FD-111', carrier: 'Blue Meridian', service: 'PA5', voyage: 'BM347E', equipment: '20GP', etd: d(8), eta: d(22), cutoff: d(6), transshipments: 0, base: 1210, surcharges: 165, port_fees: 110 },
    { id: 'FD-112', carrier: 'Pacific Gate', service: 'TP1', voyage: 'PG101E', etd: d(5), eta: d(19), cutoff: d(3), transshipments: 0, base: 3170000, surcharges: 390000, port_fees: 195000, currency: 'KRW' }
  ].map(q => ({ ...common, ...q }));
  const archetypes = [
    { carrier: 'Pacific Gate', depart: 4, extraDays: 0, transshipments: 0, uplift: 190 },
    { carrier: 'Hansea Lines', depart: 5, extraDays: 4, transshipments: 1, uplift: 0 },
    { carrier: 'Blue Meridian', depart: 6, extraDays: 0, transshipments: 0, uplift: 85 },
    { carrier: 'Northstar Ocean', depart: 11, extraDays: 4, transshipments: 1, uplift: -65 }
  ];
  for (const route of DEMO_ROUTES.filter(item => item.transit)) {
    const { origin, destination, transit, base } = route;
    for (const [index, example] of archetypes.entries()) {
      const { depart, extraDays, carrier, transshipments, uplift } = example;
      spec.push({ ...common, origin, destination, carrier, transshipments,
        id: `FD-${origin}-${destination}-${index + 1}`, service: `${destination.slice(2)}${index + 1}`, voyage: `D${index + 1}E`,
        etd: d(depart), eta: d(depart + transit + extraDays), cutoff: d(depart - 2),
        base: base + uplift, surcharges: 110, port_fees: 90 });
    }
  }
  return makeCsv(COLUMNS, spec.map(row => COLUMNS.map(k => row[k])));
}

export function dataset(rows, name, demo) {
  const origins = new Map(), destinations = new Map(), destinationsByOrigin = new Map();
  for (const row of rows) {
    origins.set(row.origin, row.origin_name);
    destinations.set(row.destination, row.destination_name);
    if (!destinationsByOrigin.has(row.origin)) destinationsByOrigin.set(row.origin, new Map());
    destinationsByOrigin.get(row.origin).set(row.destination, row.destination_name);
  }
  return { rows, name, demo, origins, destinations, destinationsByOrigin, equipment: [...new Set(rows.map(r => r.equipment))], currencies: [...new Set(rows.map(r => r.currency))] };
}
