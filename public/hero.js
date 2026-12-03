const heroSlides = [
  [
    "hero.webp",
    "Obudu Mountain Resort, Nigeria"
  ],
  [
    "hero-kpalime.webp",
    "Kpalimé, Togo"
  ],
  [
    "hero-ganvie.webp",
    "Ganvié, Benin"
  ],
  [
    "hero-kakum.webp",
    "Kakum National Park, Ghana"
  ],
  [
    "erin.webp",
    "Erin-Ijesha Waterfalls, Nigeria"
  ],
  [
    "hero-lomebeach.webp",
    "Lomé Beach, Togo"
  ],
  [
    "ouidah.webp",
    "Ouidah, Benin"
  ],
  [
    "hero-volta.webp",
    "Lake Volta, Ghana"
  ],
  [
    "abeokuta.webp",
    "Olumo Rock, Nigeria"
  ],
  [
    "hero-kouta.webp",
    "Koutammakou, Togo"
  ],
  [
    "hero-abomey.webp",
    "Royal Palaces of Abomey, Benin"
  ],
  [
    "hero-wli.webp",
    "Wli Waterfalls, Ghana"
  ],
  [
    "hero-lekki.webp",
    "Lekki Conservation Centre, Nigeria"
  ],
  [
    "lome.webp",
    "Sacré-Cœur Cathedral, Togo"
  ],
  [
    "hero-popo.webp",
    "Grand-Popo, Benin"
  ],
  [
    "hero-cape.webp",
    "Cape Coast Castle, Ghana"
  ],
  [
    "hero-zuma.webp",
    "Zuma Rock, Nigeria"
  ],
  [
    "hero-lake.webp",
    "Lake Togo, Togo"
  ],
  [
    "hero-pendjari.webp",
    "Pendjari National Park, Benin"
  ],
  [
    "hero-mole.webp",
    "Mole National Park, Ghana"
  ],
  [
    "tarkwa.webp",
    "Tarkwa Bay, Nigeria"
  ],
  [
    "hero-porto.webp",
    "Porto-Novo, Benin"
  ],
  [
    "hero-aburi.webp",
    "Aburi Botanical Gardens, Ghana"
  ],
  [
    "hero-osun.webp",
    "Osun-Osogbo Sacred Grove, Nigeria"
  ],
  [
    "hero-elmina.webp",
    "Elmina Castle, Ghana"
  ],
  [
    "carnival.webp",
    "Calabar Carnival, Nigeria"
  ],
  [
    "accra.webp",
    "Black Star Square, Ghana"
  ],
  [
    "ikogosi.webp",
    "Ikogosi Warm Springs, Nigeria"
  ]
];

const galleryControls = document.querySelector('.hero-buttons');
const galleryLabel = document.querySelector('.hero-controls .photo-label');
const galleryImages = Array.from(document.querySelectorAll('.hero-media img'));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const pauseButton = galleryControls.querySelector('[data-hero="pause"]');
let galleryIndex = 0;
let activeImage = 0;
let paused = reduceMotion.matches;
let galleryBusy = false;
let galleryTimer;

function scheduleSlide() {
  clearTimeout(galleryTimer);
  if (!paused && !document.hidden && !galleryBusy) {
    galleryTimer = setTimeout(() => showSlide(1), 5200);
  }
}

function setPaused(value) {
  paused = value;
  pauseButton.textContent = paused ? 'Play' : 'Pause';
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseButton.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
  scheduleSlide();
}

async function showSlide(direction) {
  if (galleryBusy) return;
  clearTimeout(galleryTimer);
  galleryBusy = true;
  const current = galleryImages[activeImage];
  const incoming = galleryImages[1 - activeImage];
  try {
    for (let offset = 1; offset < heroSlides.length; offset++) {
      const index = (galleryIndex + direction * offset + heroSlides.length) % heroSlides.length;
      const [file, caption] = heroSlides[index];
      incoming.src = 'assets/' + file + '?quality=hd';
      try {
        await incoming.decode();
      } catch {
        continue;
      }
      incoming.classList.add('is-incoming');
      if (!reduceMotion.matches) {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        incoming.classList.add('is-visible');
        await new Promise(resolve => setTimeout(resolve, 1280));
      } else {
        incoming.classList.add('is-visible');
      }
      current.classList.remove('is-visible');
      incoming.classList.remove('is-incoming');
      galleryLabel.textContent = caption;
      activeImage = 1 - activeImage;
      galleryIndex = index;
      break;
    }
  } finally {
    galleryBusy = false;
    scheduleSlide();
  }
}

galleryControls.querySelector('[data-hero="previous"]').addEventListener('click', () => showSlide(-1));
galleryControls.querySelector('[data-hero="next"]').addEventListener('click', () => showSlide(1));
pauseButton.addEventListener('click', () => setPaused(!paused));
document.addEventListener('visibilitychange', scheduleSlide);
reduceMotion.addEventListener('change', event => {
  if (event.matches) setPaused(true);
});
galleryControls.hidden = false;
setPaused(paused);
