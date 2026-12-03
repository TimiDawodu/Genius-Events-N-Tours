const cards = document.querySelector('#cards');
const more = document.querySelector('#more');
const dialog = document.querySelector('#tour-dialog');
const filters = [...document.querySelectorAll('[data-country]')];
const tourDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const money = new Intl.NumberFormat('en-NG', {style:'currency', currency:'NGN', minimumFractionDigits:0, maximumFractionDigits:2});
let country = 'all';
let expanded = false;
let activeCard;

function formatDate(date) {
  return tourDate.format(new Date(date + 'T12:00:00Z'));
}

function render() {
  const matches = departures.filter(tour => country === 'all' || (tour.countries ?? [tour.country]).includes(country));
  const visible = expanded ? matches : matches.slice(0, 6);
  cards.replaceChildren(...visible.map(tour => {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = '<button class="card-photo" type="button" data-photo-zoom><img loading="lazy" alt=""><span aria-hidden="true">＋</span></button><div class="card-gradient"></div><div class="card-top"><span class="country-tag"></span><span class="price-tag"></span></div><div class="card-text"><p></p><h3></h3><div class="card-actions"><button type="button" class="button primary">Book now</button><button type="button" class="card-action">Trip details</button></div></div>';
    const img = card.querySelector('img');
    img.src = 'assets/' + tour.photo + '.webp?quality=hd';
    img.alt = tour.landmark;
    card.querySelector('.country-tag').textContent = tour.countries ? 'Multi-country' : tour.country;
    card.querySelector('.price-tag').textContent = (tour.bookable ? '' : 'Est. from ') + money.format(tour.bookable ? tour.price : tour.guidePrice);
    card.querySelector('.card-text p').textContent = formatDate(tour.date) + ' · ' + tour.days + ' days';
    card.querySelector('h3').textContent = tour.name;
    img.parentElement.setAttribute('aria-label', 'Enlarge photo of ' + tour.landmark);
    for (const button of card.querySelectorAll('.card-actions button')) {
      const booking = button.classList.contains('primary');
      button.setAttribute('aria-label', (booking ? 'Book now: ' : 'Trip details: ') + tour.name);
      button.addEventListener('click', () => {
        activeCard = button;
        openTour(tour);
      });
    }
    addCardRoute(card, tour);
    return card;
  }));
  more.hidden = expanded || matches.length <= visible.length;
}

function openTour(tour) {
  const img = document.querySelector('#detail-image');
  img.src = 'assets/' + tour.photo + '.webp?quality=hd';
  img.alt = tour.landmark;
  document.querySelector('#tour-meta').textContent = tour.city + ' · ' + formatDate(tour.date) + ' · ' + tour.days + ' days';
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
    const status = Object.assign(document.createElement('p'), {className:'booking-status', textContent:'Estimated from ' + money.format(tour.guidePrice) + ' per person. Bookings are pending for this departure.'});
    booking.replaceChildren(status);
  }
  dialog.showModal();
  dialog.scrollTop = 0;
  showTourRoute(tour);
}

function filterTrips(nextCountry) {
  country = nextCountry;
  expanded = false;
  filters.forEach(item => item.setAttribute('aria-pressed', String(item.dataset.country === country)));
  render();
}

filters.forEach(filter => filter.addEventListener('click', () => filterTrips(filter.dataset.country)));
document.querySelectorAll('[data-destination]').forEach(link => link.addEventListener('click', () => filterTrips(link.dataset.destination)));
more.addEventListener('click', () => {
  expanded = true;
  render();
  cards.children[6]?.querySelector('.card-action').focus();
});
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
