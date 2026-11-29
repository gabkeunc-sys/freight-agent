// Longitude and latitude of the ports shown in the route overview.
const PORTS = {
  KRPUS: [129.07, 35.10], KRINC: [126.59, 37.45], KRPYT: [126.83, 36.97], KRULS: [129.38, 35.49], KRKAN: [127.74, 34.92],
  USLAX: [-118.26, 33.74], USLGB: [-118.22, 33.75], USOAK: [-122.31, 37.80], USNYC: [-74.05, 40.68],
  NLRTM: [4.10, 51.95], DEHAM: [9.94, 53.52], SGSIN: [103.77, 1.27], JPTYO: [139.78, 35.62], VNSGN: [106.75, 10.75]
};

const wrap = lon => ((lon + 180) % 360 + 360) % 360 - 180;

function background(ctx, width, height) {
  const sea = ctx.createLinearGradient(0, 0, width, height);
  sea.addColorStop(0, '#0d2734');
  sea.addColorStop(1, '#173d4b');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(122,182,188,.16)';
  ctx.beginPath();
  for (let x = 12; x < width; x += 24) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, height); }
  for (let y = 12; y < height; y += 24) { ctx.moveTo(0, y + 0.5); ctx.lineTo(width, y + 0.5); }
  ctx.stroke();
}

function drawLand(ctx, rings, centerLon, centerLat, scale, width, height) {
  ctx.fillStyle = '#2e5260';
  ctx.strokeStyle = '#527784';
  ctx.lineWidth = 0.75;
  for (const ring of rings) {
    let previous = centerLon + wrap(ring[0][0] - centerLon);
    const positions = ring.map(([lon, lat]) => {
      previous += wrap(lon - previous);
      return [(previous - centerLon) / scale + width / 2, (centerLat - lat) / scale + height / 2];
    });
    for (const offset of [-360 / scale, 0, 360 / scale]) {
      ctx.beginPath();
      positions.forEach(([x, y], i) => i ? ctx.lineTo(x + offset, y) : ctx.moveTo(x + offset, y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

function drawLink(ctx, start, end, height) {
  const [x0, y0] = start, [x1, y1] = end;
  const middle = Math.min(y0, y1) - Math.min(height * 0.22, Math.hypot(x1 - x0, y1 - y0) * 0.19);
  const line = ctx.createLinearGradient(x0, y0, x1, y1);
  line.addColorStop(0, '#76ebd4');
  line.addColorStop(1, '#ffd287');
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo((x0 + x1) / 2, middle, x1, y1);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [x, y, color] of [[x0, y0, '#76ebd4'], [x1, y1, '#ffd287']]) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.23;
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  }
}

export function mountRouteMap(canvas) {
  let route, land = [];
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  function draw() {
    if (!route) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    background(ctx, width, height);

    const [from, to] = route;
    canvas.dataset.map = from && to ? 'ports' : 'diagram';
    if (!from || !to) { drawLink(ctx, [width * 0.15, height * 0.64], [width * 0.85, height * 0.48], height); return; }

    const longitude = wrap(to[0] - from[0]);
    const centerLon = from[0] + longitude / 2;
    const centerLat = (from[1] + to[1]) / 2 + 3;
    const scale = Math.max((Math.abs(longitude) + 36) / width, (Math.abs(to[1] - from[1]) + 29) / height);
    const project = ([x, y]) => [wrap(x - centerLon) / scale + width / 2, (centerLat - y) / scale + height / 2];
    drawLand(ctx, land, centerLon, centerLat, scale, width, height);
    drawLink(ctx, project(from), project(to), height);
  }

  async function loadLand() {
    try {
      const url = new URL('../assets/coastlines.json', import.meta.url);
      const response = await fetch(url);
      if (!response.ok) return;
      land = await response.json();
      draw();
    } catch { /* The port markers can be drawn while the coastline is unavailable. */ }
  }

  if (typeof ResizeObserver === 'function') new ResizeObserver(draw).observe(canvas);
  else window.addEventListener('resize', draw);
  void loadLand();
  return (origin, destination) => { route = [PORTS[origin], PORTS[destination]]; draw(); };
}
