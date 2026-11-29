import { dayDiff, isDate } from '../data.js?v=6';

export const SORTS = { cost: '총운임 낮은 순', eta: '도착 빠른 순', etd: '출항 빠른 순' };

export function validate(criteria, data, today) {
  if (!data.origins.has(criteria.origin) || !data.destinations.has(criteria.destination)) return '출발항과 도착항을 선택하세요.';
  if (criteria.origin === criteria.destination) return '출발항과 도착항은 서로 달라야 합니다.';
  if (!data.destinationsByOrigin.get(criteria.origin)?.has(criteria.destination)) return '현재 데이터에 이 출발항과 도착항 조합이 없습니다. 다른 항로를 선택하세요.';
  if (!data.equipment.includes(criteria.equipment)) return '컨테이너 규격을 확인하세요.';
  if (!Number.isInteger(criteria.quantity) || criteria.quantity < 1 || criteria.quantity > 999) return '컨테이너 수량은 1~999대 사이의 정수여야 합니다.';
  if (!isDate(criteria.departureFrom) || !isDate(criteria.departureTo) || criteria.departureFrom > criteria.departureTo) return '출항 시작일과 종료일을 확인하세요.';
  if (criteria.departureTo < today) return '출항 종료일은 조회 기준일 또는 그 이후여야 합니다.';
  if (criteria.arriveBy && (!isDate(criteria.arriveBy) || criteria.arriveBy < criteria.departureFrom)) return '도착 마감일은 출항 시작일과 같거나 뒤여야 합니다.';
  if (!data.currencies.includes(criteria.currency)) return '비교 통화를 확인하세요.';
  return '';
}

const byId = (a, b) => a.id.localeCompare(b.id);
const byEta = (a, b) => a.eta.localeCompare(b.eta) || a.etd.localeCompare(b.etd) || byId(a, b);
const byCost = (a, b) => (a.total ?? Infinity) === (b.total ?? Infinity) ? byEta(a, b) : (a.total ?? Infinity) - (b.total ?? Infinity);
const byEtd = (a, b) => a.etd.localeCompare(b.etd) || byEta(a, b);
const orderBy = { cost: byCost, eta: byEta, etd: byEtd };

export function sortQuotes(rows, sort) {
  return [...rows].sort(orderBy[sort] || byCost);
}

function exclusionReasons(row, spec, today) {
  const reasons = [];
  if (row.etd < spec.departureFrom || row.etd > spec.departureTo) reasons.push('출항 기간 밖');
  if (row.etd < today) reasons.push('출항일 경과');
  if (spec.arriveBy && row.eta > spec.arriveBy) reasons.push('도착 마감 초과');
  if (spec.directOnly && row.transshipments) reasons.push('환적 항차');
  if (row.cutoff && row.cutoff < today) reasons.push('반입 마감 경과');
  if (row.valid_from && today < row.valid_from) reasons.push('견적 효력 시작 전');
  if (row.valid_to && today > row.valid_to) reasons.push('견적 유효기간 만료');
  return reasons;
}

function priceReason(row) {
  if (!row.valid_from) return '견적 미등록';
  if (row.scope === 'base_only') return '기본운임만 등록';
  if (row.scope !== 'port_to_port') return '비용 범위 미등록';
  const missing = [['base', '기본운임'], ['surcharges', '할증료'], ['port_fees', '항만비']]
    .filter(([key]) => row[key] == null).map(([, name]) => name);
  return missing.length ? `${missing.join('·')} 미입력` : '';
}

export function compareSailings(data, spec, today) {
  const rows = [], excluded = [];
  const route = data.rows.filter(r => r.origin === spec.origin && r.destination === spec.destination && r.equipment === spec.equipment);
  for (const row of route) {
    const reasons = exclusionReasons(row, spec, today);
    if (row.currency !== spec.currency) reasons.push(`비교 통화 다름 (${row.currency})`);
    if (reasons.length) { excluded.push({ row, reasons }); continue; }
    const priceIssue = priceReason(row);
    const unit = priceIssue ? null : row.base + row.surcharges + row.port_fees;
    rows.push({ ...row, unit, total: unit == null ? null : unit * spec.quantity, priceIssue, days: dayDiff(row.etd, row.eta) });
  }
  const priced = rows.filter(row => row.total != null);
  const direct = rows.filter(row => !row.transshipments);
  const cost = sortQuotes(priced, 'cost')[0];
  const eta = sortQuotes(rows, 'eta')[0];
  return { spec: { ...spec }, rows, excluded, priced: priced.length, routeCount: route.length,
    cost, eta, direct: sortQuotes(direct.filter(row => row.total != null), 'cost')[0] || sortQuotes(direct, 'eta')[0],
    directCount: direct.length, etaCostDifference: cost && eta?.total != null ? eta.total - cost.total : null,
    costLaterDays: cost && eta ? dayDiff(eta.eta, cost.eta) : null };
}
