const routePanel = document.querySelector('#tour-route');
const map = routePanel.querySelector('svg');
const routeMotion = matchMedia('(prefers-reduced-motion: reduce)');
let cancelDetailAnimation;
let mapObserver;

function svgElement(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function stopRouteAnimation() {
  cancelDetailAnimation?.();
  mapObserver?.disconnect();
}

function animateRoute(svg, duration) {
  const routeLine = svg.querySelector('.route-line');
  const bus = svg.querySelector('.route-bus');
  const length = routeLine.getTotalLength();
  const position = progress => {
    routeLine.style.strokeDashoffset = String(length * (1 - progress));
    const point = routeLine.getPointAtLength(length * progress);
    bus.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')');
  };
  routeLine.style.strokeDasharray = String(length);
  if (routeMotion.matches) {
    position(1);
    return;
  }
  position(0);
  let start;
  let frame;
  function tick(now) {
    if (!svg.isConnected) return;
    start ??= now;
    const time = Math.min((now - start) / duration, 1);
    const progress = (1 - Math.cos(Math.PI * time)) / 2;
    position(progress);
    if (time < 1) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

function routeForTour(tour) {
  return routeMaps[tour.id === 'west-africa-return' ? 'west-africa' : tour.id];
}

function drawRoute(svg, route) {
  svg.querySelector('.route-land').replaceChildren(...route.land.map(d => svgElement('path', {d})));
  svg.querySelector('.route-track').setAttribute('d', route.path);
  svg.querySelector('.route-line').setAttribute('d', route.path);
  svg.querySelector('.route-pins').replaceChildren(...route.stops.map(([, x, y], index) => {
    const group = svgElement('g', {transform:'translate(' + x + ' ' + y + ')'});
    const circle = svgElement('circle', {r:9});
    const number = svgElement('text', {y:'.33em', 'text-anchor':'middle'});
    number.textContent = index + 1;
    group.append(circle, number);
    return group;
  }));
}

function playRoute() {
  cancelDetailAnimation?.();
  cancelDetailAnimation = animateRoute(map, 2700);
}

function showTourRoute(tour) {
  stopRouteAnimation();
  const route = routeForTour(tour);
  routePanel.hidden = !route;
  if (!route) return;

  drawRoute(map, route);
  const labels = routePanel.querySelector('ol');
  labels.replaceChildren(...route.stops.map(([name], index) => {
    const item = document.createElement('li');
    const number = document.createElement('span');
    number.textContent = index + 1;
    number.setAttribute('aria-hidden','true');
    item.append(number, name);
    return item;
  }));
  const routeLine = map.querySelector('.route-line');
  const bus = map.querySelector('.route-bus');
  const length = routeLine.getTotalLength();
  const start = routeLine.getPointAtLength(0);
  routeLine.style.strokeDasharray = String(length);
  routeLine.style.strokeDashoffset = String(routeMotion.matches ? 0 : length);
  bus.setAttribute('transform','translate(' + start.x + ' ' + start.y + ')');
  if (typeof IntersectionObserver === 'undefined') {
    playRoute();
    return;
  }
  mapObserver = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    mapObserver.disconnect();
    playRoute();
  }, {threshold:0.45});
  mapObserver.observe(map);
}

routePanel.querySelector('[data-route-replay]').addEventListener('click', playRoute);
routeMotion.addEventListener('change', () => {
  if (routeMotion.matches && !routePanel.hidden && document.querySelector('#tour-dialog').open) playRoute();
});


function addCardRoute(card, tour) {
  const route = routeForTour(tour);
  if (!route) return;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'card-route-toggle';
  toggle.textContent = 'Route map';
  toggle.setAttribute('aria-label', 'Show route map for ' + tour.name);
  toggle.setAttribute('aria-controls', 'card-route-' + tour.id);
  toggle.setAttribute('aria-expanded', 'false');

  const preview = document.createElement('div');
  preview.className = 'card-route-preview';
  preview.id = 'card-route-' + tour.id;
  preview.hidden = true;
  const svg = map.cloneNode(true);
  svg.querySelector('defs').remove();
  svg.querySelector('rect').remove();
  svg.setAttribute('aria-label', route.stops.map(([name]) => name).join(' to '));
  const endpoints = document.createElement('dl');
  endpoints.className = 'card-route-endpoints';
  for (const [label, index] of [['Departure', 0], ['Arrival', route.stops.length - 1]]) {
    const endpoint = document.createElement('div');
    const term = document.createElement('dt');
    const name = document.createElement('dd');
    const marker = document.createElement('span');
    term.textContent = label;
    marker.textContent = index + 1;
    marker.setAttribute('aria-hidden', 'true');
    name.append(marker, route.stops[index][0]);
    endpoint.append(term, name);
    endpoints.append(endpoint);
  }
  preview.append(svg, endpoints);
  card.append(preview, toggle);

  let initialized = false;
  let hover = false;
  let pinned = false;
  let cancelPreview;
  function update() {
    const visible = hover || pinned;
    if (visible === !preview.hidden) return;
    preview.hidden = !visible;
    toggle.setAttribute('aria-expanded', String(visible));
    toggle.setAttribute('aria-label', (visible ? 'Hide' : 'Show') + ' route map for ' + tour.name);
    if (visible) {
      if (!initialized) {
        drawRoute(svg, route);
        initialized = true;
      }
      cancelPreview = animateRoute(svg, 2200);
    } else {
      cancelPreview?.();
    }
  }
  card.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    hover = true;
    update();
  });
  card.addEventListener('pointerleave', () => {
    hover = false;
    update();
  });
  toggle.addEventListener('click', () => {
    if (preview.hidden) pinned = true;
    else {
      pinned = false;
      hover = false;
    }
    update();
  });
}
