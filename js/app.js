import { addDays, dataset, DEMO_ROUTES, demoRoute, formatMoney, fromMinor, koreaToday, makeCsv, parseQuotes, sampleFile } from './data.js?v=3';
import { Agent } from './agent/agent.js?v=3';
import { compareSailings, sortQuotes, validate } from './agent/query.js?v=3';
import { compareCards, desc, esc, excludedList, icon, icons, iconText, quoteDetail, recommendations, resultTable, shortDay } from './ui.js?v=2';

const $ = id => document.getElementById(id);
const form = $('search-form');
const fields = form.elements;
const narrowLayout = window.matchMedia('(max-width: 740px)');
const fieldNames = ['origin', 'destination', 'equipment', 'quantity', 'departureFrom', 'departureTo', 'arriveBy', 'currency', 'directOnly'];
const today = koreaToday();
const demo = dataset(parseQuotes(sampleFile(today)), '시연용 가상 견적·항차', true);
const state = { data: demo, result: null, selected: new Set(), sort: 'cost', version: 0, fileRequest: 0 };
const agent = new Agent(updateModels);
let toastTimer;

function options(key, values, format) {
  fields[key].replaceChildren(...Array.from(values, value => new Option(format(value), Array.isArray(value) ? value[0] : value)));
}

function updatePortOptions(origin = fields.origin.value, destination = fields.destination.value) {
  const data = state.data;
  for (const [key, ports, selected] of [
    ['origin', data.origins, origin],
    ['destination', data.destinationsByOrigin.get(origin) || data.destinationsByOrigin.values().next().value, destination]
  ]) {
    options(key, ports, ([code, name]) => narrowLayout.matches ? name : `${name} · ${code}`);
    if (ports.has(selected)) fields[key].value = selected;
  }
}

function defaults(data = state.data) {
  const dates = data.rows.map(row => row.etd).filter(day => day >= today).sort();
  const first = data.demo ? data.rows[0] : data.rows.find(row => row.etd >= today) || data.rows[0];
  return {
    origin: first.origin, destination: first.destination, equipment: first.equipment, currency: first.currency,
    quantity: 1, departureFrom: today, departureTo: data.demo ? addDays(today, 16) : dates.at(-1) || addDays(today, 30),
    arriveBy: data.demo ? demoDeadline(first.origin, first.destination) : '', directOnly: false, sort: 'cost'
  };
}

function demoDeadline(origin, destination) {
  return addDays(today, demoRoute(origin, destination)?.deadline ?? 29);
}

function showResults() {
  if (window.location.hash === '#results') $('results').scrollIntoView();
  else window.location.hash = 'results';
  $('results').focus({ preventScroll: true });
}

function readForm() {
  return Object.fromEntries([...fieldNames.map(key => [key, key === 'directOnly' ? fields[key].checked : key === 'quantity' ? fields[key].valueAsNumber : fields[key].value]), ['sort', state.sort]]);
}

function updateAgentContext(spec) {
  const conditions = [
    ['anchor', `${spec.origin} → ${spec.destination}`],
    ['container', `${spec.equipment}${spec.quantity > 0 ? ` × ${spec.quantity}대` : ''}`],
    ['coins', spec.currency]
  ];
  if (spec.arriveBy) conditions.push(['flag', `${shortDay(spec.arriveBy)} 도착 마감`]);
  if (spec.directOnly) conditions.push(['ship', '직항만']);
  $('agent-context').innerHTML = conditions.map(([symbol, text]) => `<li>${icon(symbol)}${esc(text)}</li>`).join('');
}

function writeForm(spec) {
  updatePortOptions(spec.origin, spec.destination);
  for (const key of fieldNames) {
    if (key === 'directOnly') fields[key].checked = spec[key];
    else fields[key].value = spec[key];
  }
  state.sort = spec.sort;
  $('sort').value = spec.sort;
  state.demoDeadline = demoDeadline(spec.origin, spec.destination);
  updateAgentContext(spec);
}

function setData(data) {
  state.version += 1;
  state.data = data;
  options('equipment', data.equipment, value => value);
  options('currency', data.currencies, value => value);
  writeForm(defaults(data));
  const badge = $('source-badge');
  badge.dataset.live = String(!data.demo);
  iconText(badge, data.demo ? 'database' : 'shield', data.demo ? '시연 데이터 사용 중' : '내 CSV 데이터 사용 중');
  $('active-source').textContent = `${data.name} · ${data.rows.length.toLocaleString('ko-KR')}건`;
  $('demo-routes').hidden = !data.demo;
  setAnswer('현재 비교 조건을 이어서 사용할 수 있습니다. “직항만 보여줘”를 눌러 보세요.');
  runForm();
}

function updateRoute(spec) {
  for (const [side, key, ports] of [['origin', 'origin', state.data.origins], ['dest', 'destination', state.data.destinations]]) {
    $(`hero-${side}-code`).textContent = spec[key];
    $(`hero-${side}`).textContent = ports.get(spec[key]);
  }
}

function setFormError(message) {
  $('form-error').textContent = message;
  $('form-error').hidden = !message;
}

function runForm() {
  state.version += 1;
  const spec = readForm();
  const error = validate(spec, state.data, today);
  setFormError(error);
  if (error) return false;
  putResult(compareSailings(state.data, spec, today));
  return true;
}

function putResult(result) {
  state.result = result;
  state.selected.clear();
  updateRoute(result.spec);
  for (const button of $('demo-route-options').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.origin === result.spec.origin && button.dataset.destination === result.spec.destination));
  }
  $('result-count').textContent = `${result.rows.length}건`;
  $('result-caption').textContent = `${result.spec.origin} → ${result.spec.destination} · ${result.spec.equipment} × ${result.spec.quantity}대 · ${result.spec.currency} · ${state.data.demo ? '시연 데이터' : '내 CSV 데이터'}`;
  $('table-note').textContent = `총운임 비교 가능 ${result.priced}건 · 항만 간 기본운임 + 할증료 + 항만비`;
  $('recommendations').innerHTML = recommendations(result);
  $('exclusions').hidden = !result.excluded.length;
  $('exclusions').open = false;
  $('excluded-count').textContent = `${result.excluded.length}건`;
  $('excluded-list').innerHTML = excludedList(result.excluded);
  $('export').disabled = !result.routeCount;
  renderTable();
}

function renderTable() {
  $('result-table').innerHTML = resultTable(state.result, state.selected, state.sort);
  updateSelection();
}

function updateSelection() {
  const count = state.selected.size;
  $('selection').hidden = !count;
  $('selection-count').textContent = `${count}개 선택 · 최대 3개`;
  $('open-compare').disabled = count < 2;
}

function setAnswer(message, steps = [], tail = '', showResults = false) {
  const resultLink = showResults ? `<a class="agent-results-link" href="#results">${icon('chart')}<span>결과 보기</span>${icon('right')}</a>` : '';
  $('agent-answer').innerHTML = `<span class="answer-icon">${icon('message')}</span><div><p>${esc(message)}</p>${tail ? `<p><strong>${esc(tail)}</strong></p>` : ''}${resultLink}</div>`;
  $('agent-steps').hidden = !steps.length;
  $('agent-steps').open = false;
  $('trace').innerHTML = steps.map(step => `<li>${esc(step)}</li>`).join('');
}

async function runAgent(text) {
  const version = ++state.version;
  setAnswer('요청을 해석 중입니다.');
  let outcome;
  try { outcome = await agent.run(text, state.data, readForm(), today); }
  catch { outcome = { error: '요청을 처리하지 못했습니다. 비교 조건에서 다시 조회할 수 있습니다.' }; }
  if (version !== state.version) return;
  if (outcome.error) { setAnswer(outcome.error); return; }
  setFormError('');
  if (outcome.review) {
    writeForm(outcome.review);
    setAnswer('모델이 제안한 검색 조건을 입력했습니다. 확인 후 운임·항차 비교를 눌러 주세요.', outcome.steps);
    return;
  }
  writeForm(outcome.spec);
  putResult(outcome.result);
  const { result, spec, steps } = outcome;
  const best = spec.sort === 'eta' ? result.eta : spec.sort === 'etd' ? sortQuotes(result.rows, 'etd')[0] : result.cost || result.eta;
  const line = best ? `${desc(best)} · ${shortDay(best.eta)} 도착${best.total == null ? ' · 금액 확인 필요' : ` · ${formatMoney(best.total, best.currency)}`}` : '';
  const message = result.rows.length ? `${spec.directOnly ? '직항 ' : ''}조건에 맞는 비교 결과 ${result.rows.length}건을 찾았습니다.` : '조건에 맞는 항차가 없습니다. 출항 기간·도착 마감일과 제외 사유를 확인해 보세요.';
  setAnswer(message, steps, line, true);
}

function updateModels() {
  const models = [[agent.intent, '문장 유사도', $('start-embed')], [agent.llm, 'LLM', $('start-llm')]];
  const status = [];
  for (const [model, label, button] of models) {
    button.disabled = ['ready', 'loading'].includes(model.state) || (label === 'LLM' && !navigator.gpu);
    if (model.state === 'loading') status.push(`${label} 준비 중${model.progress == null ? '' : ` ${model.progress}%`}`);
    if (model.state === 'ready') status.push(`${label} 준비 완료`);
    if (model.state === 'error') status.push(`${label}을 시작하지 못했습니다. 기본 비교는 계속 사용할 수 있습니다.`);
  }
  $('model-status').textContent = status.join(' · ');
  $('agent-badge').textContent = agent.llm.state === 'ready' ? '기기 내 LLM' : agent.intent.state === 'ready' ? '규칙 · 유사도' : '규칙 해석';
}

async function checkWebGPU() {
  const button = $('check-gpu');
  const output = $('gpu-status');
  button.disabled = true;
  output.textContent = 'WebGPU 어댑터를 확인하는 중입니다.';
  try {
    const adapter = await navigator.gpu.requestAdapter();
    output.textContent = adapter ? 'WebGPU 어댑터를 감지했습니다. Qwen LLM 켜기로 실제 모델 로딩을 확인하세요.' : '사용 가능한 WebGPU 어댑터를 감지하지 못했습니다. 기본 비교는 사용할 수 있습니다.';
  } catch {
    output.textContent = '이 브라우저에서 WebGPU 어댑터를 확인할 수 없습니다. 기본 비교는 사용할 수 있습니다.';
  } finally { button.disabled = false; }
}

function setRouteControls() {
  $('demo-route-count').textContent = `${demo.origins.size}개 출발항 · ${demo.destinations.size}개 도착항`;
  $('demo-route-options').innerHTML = DEMO_ROUTES.filter(route => route.region).map(route =>
    `<button type="button" class="demo-route-option" data-origin="${route.origin}" data-destination="${route.destination}" aria-pressed="false"><span>${icon(route.icon)}</span><span><strong>${esc(demo.origins.get(route.origin))} → ${esc(demo.destinations.get(route.destination))}</strong><small>${route.region} · ${route.purpose}</small></span></button>`
  ).join('');
  $('demo-route-options').addEventListener('click', event => {
    const button = event.target.closest('.demo-route-option');
    if (!button || !state.data.demo) return;
    const { origin, destination } = button.dataset;
    writeForm({ ...defaults(demo), origin, destination, arriveBy: demoDeadline(origin, destination) });
    $('agent-input').value = '';
    if (runForm()) { setAnswer('새 시연 항로를 적용했습니다.'); showResults(); }
  });
  for (const key of ['origin', 'destination']) {
    fields[key].addEventListener('change', () => {
      if (key === 'origin') updatePortOptions();
      const spec = readForm();
      const next = demoDeadline(spec.origin, spec.destination);
      if (state.data.demo && spec.arriveBy === state.demoDeadline) fields.arriveBy.value = next;
      state.demoDeadline = next;
      const matches = state.data.rows.filter(row => row.origin === spec.origin && row.destination === spec.destination);
      if (matches.length && !matches.some(row => row.equipment === spec.equipment && row.currency === spec.currency)) {
        fields.equipment.value = matches[0].equipment;
        fields.currency.value = matches[0].currency;
      }
      updateAgentContext(readForm());
    });
  }
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}

function download(filename, csv) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = filename;
  document.body.append(link);
  link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportResult() {
  const result = state.result;
  const header = ['status', 'reason', 'id', 'carrier', 'service', 'voyage', 'origin', 'destination', 'equipment', 'quantity', 'etd', 'eta', 'cutoff', 'transshipments', 'currency', 'base', 'surcharges', 'port_fees', 'total', 'scope', 'valid_from', 'valid_to', 'source', 'source_url'];
  const fieldsFor = row => [row.id, row.carrier, row.service, row.voyage, row.origin, row.destination, row.equipment, result.spec.quantity, row.etd, row.eta, row.cutoff, row.transshipments, row.currency, ...['base', 'surcharges', 'port_fees', 'total'].map(key => row[key] == null ? '' : fromMinor(row[key], row.currency)), row.scope, row.valid_from, row.valid_to, row.source, row.source_url];
  const accepted = sortQuotes(result.rows, state.sort).map(row => [row.total == null ? 'schedule_only' : 'included', row.priceIssue, ...fieldsFor(row)]);
  const rejected = result.excluded.map(({ row, reasons }) => ['excluded', reasons.join(' / '), ...fieldsFor(row)]);
  download(`freight-${result.spec.origin}-${result.spec.destination}-${today}.csv`, makeCsv(header, [...accepted, ...rejected]));
}

function fileMessage(message, error = false) {
  $('file-message').textContent = message;
  $('file-message').dataset.error = String(error);
}

async function readFile(file) {
  if (!file) return;
  const attempt = ++state.fileRequest;
  fileMessage('CSV를 확인하는 중입니다.');
  try {
    if (!/\.csv$/i.test(file.name)) throw new Error('.csv 파일을 선택하세요.');
    if (file.size > 5 * 1024 * 1024) throw new Error('파일은 5 MB 이하여야 합니다.');
    const buffer = await file.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch {
      text = new TextDecoder('euc-kr', { fatal: true }).decode(buffer);
    }
    const rows = parseQuotes(text);
    if (attempt !== state.fileRequest) return;
    setData(dataset(rows, file.name, false));
    $('data-dialog').close();
    toast(`${rows.length.toLocaleString('ko-KR')}건을 불러왔습니다.`);
  } catch (error) {
    if (attempt !== state.fileRequest) return;
    fileMessage(`${error.message} 현재 비교 데이터가 유지됩니다.`, true);
  }
}

function defaultControls() {
  icons();
  iconText($('as-of'), 'calendar', `견적 유효기간 확인 기준 ${today} · 한국 날짜`);
  setRouteControls();
  setData(demo);
  if (!navigator.gpu) {
    $('check-gpu').disabled = true;
    $('gpu-status').textContent = '이 브라우저에서 WebGPU를 사용할 수 없습니다. 기본 비교와 예시 문장은 실행됩니다.';
  }
  updateModels();
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!runForm()) return;
    setAnswer('비교 조건을 업데이트했습니다.');
    if (narrowLayout.matches) showResults();
  });
  form.addEventListener('input', () => { state.version += 1; updateAgentContext(readForm()); });
  $('reset').addEventListener('click', () => { writeForm(defaults()); $('agent-input').value = ''; runForm(); setAnswer('비교 조건을 초기화했습니다.'); });
  $('agent-form').addEventListener('submit', async event => { event.preventDefault(); const text = $('agent-input').value.trim(); if (text) await runAgent(text); });
  $('agent-input').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); $('agent-form').requestSubmit(); }
  });
  for (const button of document.querySelectorAll('[data-command]')) button.addEventListener('click', async () => { $('agent-input').value = button.dataset.command; await runAgent(button.dataset.command); });
  $('start-embed').addEventListener('click', () => agent.intent.start());
  $('start-llm').addEventListener('click', () => agent.startLLM());
  $('check-gpu').addEventListener('click', checkWebGPU);
  $('sort').addEventListener('change', () => { state.version += 1; state.sort = $('sort').value; renderTable(); });
  for (const id of ['open-data', 'source-badge']) $(id).addEventListener('click', () => { fileMessage(''); $('data-dialog').showModal(); });
  for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());
  $('pick-file').addEventListener('click', () => $('csv-file').click());
  $('csv-file').addEventListener('change', async event => { const [file] = event.target.files; event.target.value = ''; await readFile(file); });
  const zone = $('drop-zone');
  zone.addEventListener('dragover', event => { event.preventDefault(); zone.classList.add('drag'); });
  zone.addEventListener('dragleave', event => { if (!zone.contains(event.relatedTarget)) zone.classList.remove('drag'); });
  zone.addEventListener('drop', async event => { event.preventDefault(); zone.classList.remove('drag'); await readFile(event.dataTransfer.files[0]); });
  $('data-dialog').addEventListener('close', () => { state.fileRequest += 1; });
  $('sample-download').addEventListener('click', () => download('freight-quotes-template.csv', sampleFile(today)));
  $('sample-reset').addEventListener('click', () => { setData(demo); $('data-dialog').close(); toast('시연 데이터를 사용합니다.'); });
  $('export').addEventListener('click', exportResult);
  const tabs = [...document.querySelectorAll('.section-nav a')];
  const updateNavigation = () => {
    const active = tabs.find(tab => tab.hash === window.location.hash) || tabs[0];
    for (const tab of tabs) {
      if (tab === active) tab.setAttribute('aria-current', 'location');
      else tab.removeAttribute('aria-current');
    }
  };
  updateNavigation();
  window.addEventListener('hashchange', updateNavigation);
  narrowLayout.addEventListener('change', () => updatePortOptions());
}

function resultControls() {
  $('recommendations').addEventListener('click', event => {
    const button = event.target.closest('[data-rec]');
    if (!button) return;
    const row = Array.from($('result-table').querySelectorAll('[data-row]')).find(el => el.dataset.row === button.dataset.rec);
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 1500);
    row.querySelector('[data-detail]').focus({ preventScroll: true });
  });
  $('result-table').addEventListener('change', event => {
    const checkbox = event.target.closest('[data-pick]');
    if (!checkbox) return;
    const id = checkbox.dataset.pick;
    if (checkbox.checked && state.selected.size >= 3) { checkbox.checked = false; toast('비교 항차는 최대 3개까지 선택할 수 있습니다.'); return; }
    if (checkbox.checked) state.selected.add(id);
    else state.selected.delete(id);
    checkbox.closest('tr').classList.toggle('chosen', checkbox.checked);
    updateSelection();
  });
  $('result-table').addEventListener('click', event => {
    const button = event.target.closest('[data-detail]');
    if (!button) return;
    const row = state.result.rows.find(item => item.id === button.dataset.detail);
    $('detail-subtitle').textContent = desc(row);
    $('detail-content').innerHTML = quoteDetail(row, state.result.spec.quantity);
    $('detail-dialog').showModal();
  });
  $('clear-selection').addEventListener('click', () => { state.selected.clear(); renderTable(); $('sort').focus(); });
  $('open-compare').addEventListener('click', () => {
    const rows = state.result.rows.filter(row => state.selected.has(row.id));
    if (rows.length < 2) return;
    $('compare-content').innerHTML = compareCards(rows);
    $('compare-dialog').showModal();
  });
}

defaultControls();
resultControls();
