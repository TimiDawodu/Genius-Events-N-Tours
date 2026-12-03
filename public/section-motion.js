const sectionMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ribbon = document.querySelector('.ribbon');
const ribbonPause = ribbon.querySelector('.ribbon-pause');
const destinationSection = document.querySelector('.destination-motion');
const destinationTrail = destinationSection.querySelector('.destination-trail');
const destinationLine = destinationTrail.querySelector('.destination-trail-line');
const destinationHop = destinationTrail.querySelector('.destination-trail-hop');
const destinationMarker = destinationTrail.querySelector('.destination-trail-marker');
const destinationSquare = destinationSection.querySelector('.destination-square');
const destinationLabel = destinationSection.querySelector('.destination-label');
const destinationCards = [...destinationSection.querySelectorAll('.destination-card')];
let destinationFrame;
let destinationsVisible = false;
let motionPaused = false;

function stopDestinationMotion() {
  cancelAnimationFrame(destinationFrame);
  destinationTrail.hidden = true;
  destinationSquare.classList.remove('in-motion');
  for (const card of destinationCards) card.classList.remove('trail-visited');
}

function animateDestinations() {
  stopDestinationMotion();
  if (!destinationsVisible || sectionMotion.matches || motionPaused) return;

  const area = destinationSection.getBoundingClientRect();
  const square = destinationSquare.getBoundingClientRect();
  const label = destinationLabel.getBoundingClientRect();
  const grid = destinationSection.querySelector('.destinations').getBoundingClientRect();
  const startX = square.left - area.left + square.width / 2;
  const startY = square.top - area.top + square.height / 2;
  const endX = label.right - area.left + 13;
  const upperY = grid.top - area.top - 12;

  const cardRects = destinationCards.map(card => card.getBoundingClientRect());
  const stopPoints = cardRects.map(card => [card.left + card.width / 2 - area.left, card.top + card.height * .24 - area.top]);
  // Run to the edge of the heading, then just above the cards before reaching each stop in reading order.
  const first = stopPoints[0];
  const rightEdge = area.width - 8;
  const path = [[endX,startY],[rightEdge,startY],[rightEdge,upperY],[first[0],upperY],first];
  stopPoints.slice(1).forEach((point, index) => {
    const previous = stopPoints[index];
    if (point[1] > previous[1] + 20) {
      const gapY = cardRects[index + 1].top - area.top - 5;
      path.push([previous[0],gapY],[point[0],gapY]);
    }
    path.push(point);
  });

  destinationTrail.setAttribute('viewBox', '0 0 ' + area.width + ' ' + area.height);
  destinationHop.setAttribute('d', 'M' + startX + ' ' + startY + ' Q' + ((startX + endX) / 2) + ' ' + (startY - 69) + ' ' + endX + ' ' + startY);
  destinationLine.setAttribute('d', 'M' + path.map(point => point.join(' ')).join(' L'));
  destinationTrail.hidden = false;
  const hopLength = destinationHop.getTotalLength();
  const routeLength = destinationLine.getTotalLength();
  let distance = 0;
  let stopIndex = 0;
  const stops = [];
  path.forEach((point, index) => {
    if (index) distance += Math.hypot(point[0] - path[index - 1][0], point[1] - path[index - 1][1]);
    if (point === stopPoints[stopIndex]) {
      stops.push(distance);
      stopIndex++;
    }
  });
  destinationLine.style.strokeDasharray = String(routeLength);
  destinationLine.style.strokeDashoffset = String(routeLength);
  destinationMarker.setAttribute('transform', 'translate(' + startX + ' ' + startY + ')');
  destinationSquare.classList.add('in-motion');
  let started;
  let nextStop = 0;

  function tick(now) {
    started ??= now;
    const elapsed = now - started;
    const jump = Math.min(elapsed / 650, 1);
    const progress = Math.max(0, Math.min((elapsed - 650) / 3650, 1));
    const eased = (1 - Math.cos(progress * Math.PI)) / 2;
    const traveled = routeLength * eased;
    const point = jump < 1 ? destinationHop.getPointAtLength(hopLength * jump) :
      destinationLine.getPointAtLength(traveled);
    destinationLine.style.strokeDashoffset = String(routeLength - traveled);
    destinationMarker.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')');
    while (nextStop < stops.length && traveled + .5 >= stops[nextStop]) {
      destinationCards[nextStop++].classList.add('trail-visited');
    }
    if (progress < 1) destinationFrame = requestAnimationFrame(tick);
  }
  destinationFrame = requestAnimationFrame(tick);
}

function updateSectionMotion() {
  ribbonPause.hidden = sectionMotion.matches;
  const paused = motionPaused || sectionMotion.matches;
  ribbon.classList.toggle('motion-paused', paused);
  ribbonPause.textContent = motionPaused ? '▶' : 'Ⅱ';
  ribbonPause.setAttribute('aria-label', motionPaused ? 'Play section animations' : 'Pause section animations');
  animateDestinations();
}

ribbonPause.addEventListener('click', () => {
  motionPaused = !motionPaused;
  updateSectionMotion();
});
sectionMotion.addEventListener('change', updateSectionMotion);
const destinationObserver = new IntersectionObserver(([entry]) => {
  destinationsVisible = entry.isIntersecting;
  animateDestinations();
}, {threshold:.15});
destinationObserver.observe(destinationSection);
new ResizeObserver(animateDestinations).observe(destinationSection);
updateSectionMotion();
