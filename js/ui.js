import { addDays, dayDiff, formatMoney } from './data.js?v=6';
import { sortQuotes } from './agent/query.js';

const drawings = {
  ship: '<path d="M6 12V6h12v6M9 6V3h6v3M3 14l9-4 9 4-3 5H6l-3-5ZM3 22c3 0 4-2 6-2s2 2 3 2 2-2 3-2 3 2 6 2M12 11v6"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.3-4.3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  sliders: '<path d="M4 7h7m4 0h5M4 17h4m4 0h8"/><circle cx="13" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2.6 7.6M3 4v7h7"/>',
  arrow: '<path d="M4 12h15m-5-5 5 5-5 5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/>',
  sparkles: '<path d="M12 3 9.5 9.5 3 12l6.5 2.5L12 21l2.5-6.5L21 12l-6.5-2.5L12 3ZM19 3v4m-2-2h4M5 17v4m-2-2h4"/>',
  send: '<path d="m21 3-7 18-3-8-8-3 18-7ZM21 3 11 13"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M9 2h6m-3 7v5l3 2m4-11 2 2"/>',
  coins: '<ellipse cx="10" cy="6" rx="7" ry="3"/><path d="M3 6v9c0 3 14 3 14 0V6M3 10c0 3 14 3 14 0m3 0c1 .6 1 1 1 2v6c0 2-4 3-8 3"/>',
  message: '<path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5H4l1.8-3.2A7.5 7.5 0 1 1 21 11.5Z"/><path d="M9 11h.01m3 0h.01m3 0h.01"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4m-11-4h2v2h-2z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  shield: '<path d="M12 22s7-3.3 7-10V5l-7-3-7 3v7c0 6.7 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M4 15v2a8 8 0 0 0 16 0v-2M2 17l2-2 2 2m12 0 2-2 2 2"/>',
  flag: '<path d="M5 21V4m0 1c5-4 9 3 14-1v9c-5 4-9-3-14 1"/>',
  container: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 9v6m4-6v6m4-6v6M3 9h2m14 6h2"/>',
  boxes: '<path d="m12 2 5 3v5l-5 3-5-3V5l5-3Zm-5 9 5 3v5l-5 3-5-3v-5l5-3Zm10 0 5 3v5l-5 3-5-3v-5l5-3Z"/>',
  chart: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 16v-4m4 4V8m4 8v-6"/>',
  sort: '<path d="M4 6h16M4 12h12M4 18h8"/>',
  file: '<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4m-9 5h6m-6 4h6"/>'
};

export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.72" stroke-linecap="round" stroke-linejoin="round">${drawings[name] || ''}</svg>`;
}

export function icons(scope = document) {
  for (const el of scope.querySelectorAll('[data-icon]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
}

// WMS grid.js에서 사용자 입력을 HTML에 넣기 전에 수행하는 이스케이프와 동일한 역할.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function iconText(element, symbol, text) {
  element.innerHTML = icon(symbol);
  element.append(document.createTextNode(text));
}

const shortDay = day => day ? `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}` : '미확인';
const journey = row => row.transshipments ? `환적 ${row.transshipments}회` : '직항';
const money = row => row.total == null ? '총운임 미산출' : formatMoney(row.total, row.currency);
const desc = row => [row.carrier, row.voyage || row.service || row.id].join(' · ');

function rec({ kind, symbol, label, value, note }) {
  return `<div class="rec ${kind}"><span class="rec-icon">${icon(symbol)}</span><span class="rec-label">${label}</span><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`;
}

export function recommendations(result) {
  const { cost, eta, direct, etaCostDifference, costLaterDays } = result;
  const costNote = cost ? `${cost.carrier} · ${shortDay(cost.eta)} 도착` : '비교 가능한 총운임 없음';
  let etaNote = eta ? `${eta.carrier} · ${eta.days}일` : '조회 조건에 맞는 항차 없음';
  if (etaCostDifference > 0 && costLaterDays > 0) etaNote = `${costLaterDays}일 먼저 · ${formatMoney(etaCostDifference, eta.currency)} 추가`;
  return [
    rec({ kind: 'cost', symbol: 'coins', label: '총운임 최저', value: cost ? money(cost) : '—', note: costNote }),
    rec({ kind: 'eta', symbol: 'timer', label: '가장 빠른 도착', value: eta ? `${shortDay(eta.eta)} 도착` : '해당 없음', note: etaNote }),
    rec({ kind: 'direct', symbol: 'ship', label: '추천 직항', value: direct ? (direct.total == null ? `${shortDay(direct.eta)} 도착` : money(direct)) : '해당 없음', note: direct ? `${direct.carrier} · ${direct.priceIssue || `${shortDay(direct.eta)} 도착`}` : '조건에 맞는 직항 없음' })
  ].join('');
}

export function tradeoffChart(result) {
  const rated = result.rows.filter(row => row.total != null);
  if (!rated.length) return '<p class="plot-empty">비교할 수 있는 총운임이 없습니다.</p>';

  const chronological = sortQuotes(rated, 'eta');
  const byCost = sortQuotes(rated, 'cost');
  const earliest = chronological[0].eta, latest = chronological.at(-1).eta;
  const smallest = byCost[0].total, largest = byCost.at(-1).total;
  const currency = result.spec.currency;
  const days = dayDiff(earliest, latest), span = largest - smallest;
  const x = date => days ? 6 + 88 * dayDiff(earliest, date) / days : 50;
  const y = total => span ? 7 + 86 * (total - smallest) / span : 50;
  const data = new Set([chronological[0], chronological.at(-1), byCost.at(-1), ...byCost.slice(0, 77)]);
  const points = [...data].map(row => {
    const markers = [row.id === result.cost?.id ? 'lowest' : '', row.id === result.eta?.id ? 'fastest' : ''].filter(Boolean);
    const text = `${desc(row)} · ${row.eta} 도착 · ${money(row)} · ${journey(row)}${markers.length ? ` · ${markers.map(marker => marker === 'lowest' ? '최저 운임' : '가장 빠른 도착').join('·')}` : ''}`;
    return `<i class="plot-point ${row.transshipments ? 'via' : 'direct'} ${markers.join(' ')}" style="left:${x(row.eta).toFixed(2)}%; bottom:${y(row.total).toFixed(2)}%" title="${esc(text)}"></i>`;
  }).join('');
  const moneyTicks = span ? [largest, smallest + Math.round(span / 2), smallest] : [smallest];
  const dateTicks = days > 1 ? [earliest, addDays(earliest, Math.round(days / 2)), latest] : [...new Set([earliest, latest])];
  const description = `${data.size}건의 도착일과 총운임. ${earliest}부터 ${latest}까지, ${formatMoney(smallest, currency)}부터 ${formatMoney(largest, currency)}까지.`;
  return `<div class="plot" role="img" aria-label="${esc(description)}">
    <div class="plot-y" aria-hidden="true">${moneyTicks.map(value => `<span style="bottom:${y(value).toFixed(2)}%">${esc(formatMoney(value, currency))}</span>`).join('')}</div>
    <div class="plot-area" aria-hidden="true">${points}</div>
    <div class="plot-x" aria-hidden="true">${dateTicks.map(date => `<span style="left:${x(date).toFixed(2)}%">${shortDay(date)}</span>`).join('')}</div>
  </div><div class="plot-legend"><span><i class="direct"></i>직항</span><span><i class="via"></i>환적</span><span><i class="lowest"></i>최저 운임</span>${result.eta?.total != null ? '<span><i class="fastest"></i>빠른 도착</span>' : ''}<span class="plot-count">${data.size === rated.length ? `${data.size}건` : `${rated.length}건 중 ${data.size}건`}</span></div>`;
}

const label = (text, symbol) => `<span class="mobile-label" aria-hidden="true">${icon(symbol)}${text}</span>`;

export function resultTable(result, selected, sort) {
  if (!result.rows.length) return `<div class="empty">${icon('search')}<strong>조건에 맞는 항차가 없습니다.</strong><span>${result.routeCount ? '출항 기간과 도착 마감일을 확인하거나 제외 사유를 열어 보세요.' : '선택한 항로·컨테이너 규격의 데이터가 없습니다.'}</span></div>`;
  const rows = sortQuotes(result.rows, sort).map(row => {
    const chosen = selected.has(row.id);
    return `<tr data-row="${esc(row.id)}"${chosen ? ' class="chosen"' : ''}>
      <td class="pick-cell"><label class="select-quote"><input type="checkbox" class="pick" data-pick="${esc(row.id)}" aria-label="${esc(desc(row))} 비교에 추가" ${chosen ? 'checked' : ''}><span class="mobile-select" aria-hidden="true">선택</span></label></td>
      <td class="carrier"><span class="carrier-symbol" aria-hidden="true">${icon('ship')}</span><div><strong>${esc(row.carrier)}</strong><small>${esc([row.service, row.voyage || row.id].filter(Boolean).join(' · '))}</small></div></td>
      <td class="schedule etd">${label('출항 ETD', 'anchor')}<strong>${shortDay(row.etd)}</strong><small>반입 ${shortDay(row.cutoff)}</small></td>
      <td class="schedule eta">${label('도착 ETA', 'flag')}<strong>${shortDay(row.eta)}</strong><small>운송 ${row.days}일</small></td>
      <td class="method"><span class="tag ${row.transshipments ? 'gray' : 'teal'}">${icon(row.transshipments ? 'arrow' : 'ship')}${journey(row)}</span></td>
      <td class="money">${label(`총운임 · ${result.spec.quantity}대`, 'coins')}<span class="${row.total == null ? 'unpriced' : ''}">${money(row)}</span><small>${row.priceIssue || `1대 ${formatMoney(row.unit, row.currency)}`}</small></td>
      <td class="detail-cell"><button type="button" class="detail-btn" data-detail="${esc(row.id)}">${icon('file')}<span>견적 근거</span>${icon('right')}</button></td></tr>`;
  }).join('');
  return `<div class="table-shell"><table class="result-grid"><thead><tr><th scope="col"><span class="sr-only">비교 선택</span></th><th scope="col">선사 · 항차</th><th scope="col">출항 ETD</th><th scope="col">도착 ETA</th><th scope="col">운송 유형</th><th scope="col">총운임 · ${result.spec.quantity}대</th><th scope="col">상세</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function excludedList(excluded) {
  const limit = 100;
  return `<ul class="excluded-rows">${excluded.slice(0, limit).map(({ row, reasons }) => `<li><strong>${icon('ship')}${esc(desc(row))}</strong><span>${esc(reasons.join(' · '))}</span></li>`).join('')}</ul>${excluded.length > limit ? `<p class="extra">첫 ${limit}건을 표시합니다. 전체 제외 사유는 결과 CSV에 포함됩니다.</p>` : ''}`;
}

function block(label, value) { return `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`; }

export function quoteDetail(row, quantity) {
  const route = `${row.origin_name} (${row.origin}) → ${row.destination_name} (${row.destination})`;
  const scope = { port_to_port: '항만 간', base_only: '기본 운임만', unknown: '범위 미확인' }[row.scope];
  return `<dl class="detail-grid">
    ${block('항로', route)}${block('컨테이너 · 수량', `${row.equipment} · ${quantity}대`)}
    ${block('출항 ETD · 현지', row.etd)}${block('도착 ETA · 현지', `${row.eta} · ${row.days}일`)}
    ${block('반입 마감일', row.cutoff || '미확인')}${block('운송 유형', journey(row))}
    ${block('견적 유효기간', row.valid_from ? `${row.valid_from} ~ ${row.valid_to}` : '미등록')}${block('비용 범위 · 통화', `${scope} · ${row.currency}`)}
    </dl><h3 class="cost-heading">${icon('coins')} 비용 내역 · 1대 기준</h3><dl class="costs">
    ${block('기본운임', formatMoney(row.base, row.currency))}${block('할증료', formatMoney(row.surcharges, row.currency))}${block('항만비', formatMoney(row.port_fees, row.currency))}
    <div class="total"><dt>${quantity}대 총운임</dt><dd>${esc(row.total == null ? row.priceIssue : money(row))}</dd></div></dl>
    <p class="evidence">${icon('database')} 출처 · ${row.source_url ? `<a href="${esc(row.source_url)}" target="_blank" rel="noopener noreferrer">${esc(row.source)}</a>` : esc(row.source)}</p>`;
}

export function compareTable(rows) {
  const fastest = sortQuotes(rows, 'eta')[0];
  const cheapest = sortQuotes(rows.filter(row => row.total != null), 'cost')[0];
  const data = [
    ['총운임', row => [money(row), row.priceIssue]],
    ['운임 차이', row => row.total == null ? ['—'] : row.total === cheapest.total ? ['선택 항차 중 최저'] : [`+${formatMoney(row.total - cheapest.total, row.currency)}`]],
    ['도착 ETA', row => [row.eta, row.eta === fastest.eta ? '가장 빠른 도착' : `${dayDiff(fastest.eta, row.eta)}일 늦음`]],
    ['출항 ETD', row => [row.etd]],
    ['운송 유형', row => [journey(row)]]
  ];
  return `<div class="compare-scroll" tabindex="0" role="region" aria-label="선택 항차 비교 표"><table class="compare-table" data-count="${rows.length}"><thead><tr><th scope="col">항목</th>${rows.map(row => `<th scope="col">${esc(row.carrier)}<small>${esc(row.voyage || row.id)}</small></th>`).join('')}</tr></thead><tbody>${data.map(([name, values]) => `<tr><th scope="row">${name}</th>${rows.map(row => {
    const [main, note] = values(row);
    return `<td><strong>${esc(main)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export { desc, shortDay };
