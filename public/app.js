const cards = document.querySelector('#cards');
const more = document.querySelector('#more');
const dialog = document.querySelector('#tour-dialog');
const yearFilter = document.querySelector('#year-filter');
const monthFilter = document.querySelector('#month-filter');
const countryFilter = document.querySelector('#country-filter');
const eventCards = document.querySelector('#event-cards');
const resultCount = document.querySelector('#tour-count');
const tourDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const money = new Intl.NumberFormat('en-NG', {style:'currency', currency:'NGN', minimumFractionDigits:0, maximumFractionDigits:2});
let country = 'all';
let month = 'all';
let year = '2027';
let expanded = false;
let activeCard;

function formatDate(date) {
  return tourDate.format(new Date(date + 'T12:00:00Z'));
}

function dateRange(item) {
  return item.endDate && item.endDate !== item.date ? formatDate(item.date) + ' – ' + formatDate(item.endDate) : formatDate(item.date);
}

function render() {
  const matches = departures.filter(tour => !tour.retired && tour.date.startsWith(year) && (month === 'all' || tour.date.slice(5,7) === month) && (country === 'all' || (tour.countries ?? [tour.country]).includes(country)));
  resultCount.textContent = matches.length + (matches.length === 1 ? ' departure' : ' departures') + ' · ' + year;
  const visible = expanded ? matches : matches.slice(0, 6);
  cards.replaceChildren(...visible.map(tour => {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = '<button class="card-photo" type="button" data-photo-zoom><img loading="lazy" alt=""><span aria-hidden="true">＋</span></button><div class="card-gradient"></div><div class="card-top"><span class="country-tag"></span><span class="price-tag"></span></div><div class="card-text"><p class="date-line"></p><h3></h3><p class="destination-line"></p><div class="card-actions"><button type="button" class="button primary">Book now</button><button type="button" class="card-action">Trip details</button></div></div>';
    const img = card.querySelector('img');
    if (tour.photo) {
      img.src = 'assets/' + tour.photo + '.webp?quality=hd';
      img.alt = tour.landmark;
    } else {
      card.classList.add('no-photo');
      card.dataset.region = tour.region || tour.country;
      img.parentElement.remove();
    }
    card.querySelector('.country-tag').textContent = tour.countries ? 'Multi-country' : tour.country;
    card.querySelector('.price-tag').textContent = tour.bookable ? money.format(tour.price) : tour.guidePrice ? 'Est. from ' + money.format(tour.guidePrice) : 'Price TBA';
    card.querySelector('.date-line').textContent = dateRange(tour) + ' · ' + tour.days + (tour.days === 1 ? ' day' : ' days');
    card.querySelector('.destination-line').textContent = tour.city + ' · ' + (tour.countries ?? [tour.country]).join(' / ');
    card.querySelector('h3').textContent = tour.name;
    if (tour.photo) img.parentElement.setAttribute('aria-label', 'Enlarge photo of ' + tour.landmark);
    const primary = card.querySelector('.card-actions .primary');
    if (!tour.bookable) {
      primary.textContent = 'View trip';
      card.querySelector('.card-action').remove();
    }
    for (const button of card.querySelectorAll('.card-actions button')) {
      const booking = button.classList.contains('primary');
      button.setAttribute('aria-label', (booking && tour.bookable ? 'Book now: ' : 'Trip details: ') + tour.name);
      button.addEventListener('click', () => {
        activeCard = button;
        openTour(tour);
      });
    }
    addCardRoute(card, tour);
    return card;
  }));
  more.textContent = 'Show all ' + matches.length + ' departures';
  more.hidden = expanded || matches.length <= visible.length;
  if (!matches.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-list';
    empty.textContent = 'No departures match these filters. Try another month or country.';
    cards.append(empty);
  }
}

function openTour(tour) {
  const img = document.querySelector('#detail-image');
  img.parentElement.hidden = !tour.photo;
  if (tour.photo) { img.src = 'assets/' + tour.photo + '.webp?quality=hd'; img.alt = tour.landmark; }
  else { img.removeAttribute('src'); img.alt = ''; }
  document.querySelector('#tour-meta').textContent = tour.city + ' · ' + (tour.countries ?? [tour.country]).join(' / ') + ' · ' + dateRange(tour) + ' · ' + tour.days + (tour.days === 1 ? ' day' : ' days');
  document.querySelector('#tour-title').textContent = tour.name;
  document.querySelector('#tour-description').textContent = tour.description;
  const stops = document.querySelector('#tour-stops');
  stops.previousElementSibling.hidden = tour.stops.length === 0;
  stops.replaceChildren(...tour.stops.map(stop => Object.assign(document.createElement('li'), {textContent:stop})));
  const booking = document.querySelector('#tour-booking');
  if (tour.bookable) {
    const amount = money.format(tour.price);
    const pay = Object.assign(document.createElement('button'), {type:'button', className:'button primary', textContent:tour.testCheckout ? 'Test checkout · ' + amount : 'Book and pay · ' + amount});
    const help = Object.assign(document.createElement('p'), {textContent:'Enter your email at Bachs checkout to receive your ticket after payment.'});
    const notice = document.createElement('p');
    notice.setAttribute('aria-live','polite');
    pay.addEventListener('click', async () => {
      pay.disabled = true;
      notice.textContent = 'Opening checkout…';
      try {
        const result = await fetch('/api/checkout/' + encodeURIComponent(tour.id), {method:'POST'});
        if (result.status === 401) {
          window.location.assign('/sign-in?return_to=' + encodeURIComponent('/?tour=' + tour.id));
          return;
        }
        if (!result.ok) {
          notice.textContent = await result.text();
          pay.disabled = false;
          return;
        }
        const {checkout} = await result.json();
        window.location.assign(checkout);
      } catch {
        notice.textContent = 'Checkout is temporarily unavailable. Please try again.';
        pay.disabled = false;
      }
    });
    booking.replaceChildren(pay, help, notice);
  } else {
    const status = Object.assign(document.createElement('p'), {className:'booking-status', textContent:tour.retired ? 'This departure is no longer listed. Please contact Genius Events & Tours about any existing reservation.' : (tour.guidePrice ? 'Estimated from ' + money.format(tour.guidePrice) + ' per person. ' : 'Price to be announced. ') + 'Proposed dates. Bookings are not yet open.'});
    booking.replaceChildren(status);
  }
  dialog.showModal();
  dialog.scrollTop = 0;
  showTourRoute(tour);
}

function filterTrips(nextCountry) {
  country = nextCountry;
  month = 'all';
  year = '2027';
  yearFilter.value = year;
  monthFilter.value = month;
  countryFilter.value = country;
  expanded = false;
  render();
}

[yearFilter, monthFilter, countryFilter].forEach(filter => filter.addEventListener('change', () => {
  year = yearFilter.value;
  month = monthFilter.value;
  country = countryFilter.value;
  expanded = false;
  render();
}));
document.querySelectorAll('[data-destination]').forEach(link => link.addEventListener('click', () => filterTrips(link.dataset.destination)));
more.addEventListener('click', () => {
  expanded = true;
  render();
  cards.children[6]?.querySelector('.card-actions button')?.focus();
});

function renderEvents() {
  eventCards.replaceChildren(...events2027.map(event => {
    const card = document.createElement('article');
    card.className = 'event-card';
    const date = document.createElement('time');
    date.dateTime = event.date;
    date.textContent = dateRange(event);
    const name = Object.assign(document.createElement('h3'), {textContent:event.name});
    const destination = Object.assign(document.createElement('p'), {className:'event-destination',textContent:event.city + ', ' + event.country});
    const description = Object.assign(document.createElement('p'), {textContent:event.description});
    const status = Object.assign(document.createElement('p'), {className:'event-status',textContent:'Proposed · Tickets not open'});
    card.append(date, name, destination, description, status);
    return card;
  }));
}
renderEvents();
dialog.addEventListener('close', () => {
  stopRouteAnimation();
  activeCard?.focus();
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) {
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  }
});
render();

const returningTourId = new URLSearchParams(window.location.search).get('tour');
const returningTour = departures.find(tour => tour.id === returningTourId);
if (returningTour) openTour(returningTour);
