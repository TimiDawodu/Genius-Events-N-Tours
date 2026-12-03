const photoViewer = document.querySelector('#photo-viewer');
const enlargedPhoto = photoViewer.querySelector('img');
const photoCaption = photoViewer.querySelector('figcaption');
let photoTrigger;

function openPhoto(button, source, caption) {
  if (!source) return;
  photoTrigger = button;
  enlargedPhoto.src = source;
  enlargedPhoto.alt = caption || 'Destination photo';
  photoCaption.textContent = caption;
  photoViewer.showModal();
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-photo-zoom]');
  if (!button) return;
  const image = button.querySelector('img');
  openPhoto(button, image.currentSrc || image.src, image.alt || button.dataset.photoZoom);
});

document.querySelector('[data-hero-zoom]').addEventListener('click', event => {
  const image = document.querySelector('.hero-media .is-visible:not(.is-incoming)');
  const caption = document.querySelector('.hero-controls .photo-label').textContent;
  if (image) openPhoto(event.currentTarget, image.currentSrc || image.src, caption);
});
photoViewer.addEventListener('click', event => {
  if (event.target === photoViewer) photoViewer.close();
});
photoViewer.addEventListener('close', () => photoTrigger?.focus());
