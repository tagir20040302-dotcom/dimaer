(() => {
  const cards = [...document.querySelectorAll('[data-daily-item]')];
  const filters = [...document.querySelectorAll('[data-filter]')];
  const status = document.querySelector('[data-filter-status]');
  const dialog = document.querySelector('.daily-viewer');
  const image = dialog.querySelector('.case-lightbox-image');
  const video = dialog.querySelector('video');
  const mediaModes = dialog.querySelector('.daily-media-modes');
  const modeButtons = [...mediaModes.querySelectorAll('button')];
  const previous = dialog.querySelector('[data-daily-prev]');
  const next = dialog.querySelector('[data-daily-next]');
  const error = dialog.querySelector('.daily-media-error');
  let visibleCards = cards;
  let currentCard;

  filters.forEach(button => button.addEventListener('click', () => {
    filters.forEach(filter => filter.setAttribute('aria-pressed', String(filter === button)));
    const category = button.dataset.filter;
    cards.forEach(card => {
      card.hidden = category !== 'all' && !card.dataset.categories.split(' ').includes(category);
    });
    visibleCards = cards.filter(card => !card.hidden);
    status.textContent = `${button.textContent}: ${visibleCards.length} из ${cards.length}`;
  }));

  const stopVideo = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  };

  const setMode = mode => {
    const showVideo = mode === 'video' && Boolean(currentCard.dataset.video);
    const preview = currentCard.querySelector('.daily-art img');
    modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mediaMode === (showVideo ? 'video' : 'image'))));
    image.hidden = showVideo;
    video.hidden = !showVideo;
    error.hidden = true;
    error.textContent = '';
    if (showVideo) {
      video.src = currentCard.dataset.video;
      video.poster = preview.src;
      video.setAttribute('aria-label', `${currentCard.dataset.title} — анимация`);
      const source = video.src;
      video.play().catch(playError => {
        if (playError.name === 'AbortError' || video.src !== source || video.hidden || !dialog.open) return;
        error.textContent = 'Нажмите кнопку воспроизведения, чтобы запустить видео.';
        error.hidden = false;
      });
    } else {
      stopVideo();
      image.src = preview.dataset.fullImage || preview.currentSrc || preview.src;
      image.alt = preview.alt;
    }
  };

  const openCard = card => {
    stopVideo();
    currentCard = card;
    dialog.querySelector('h2').textContent = `DAY ${card.dataset.day.padStart(2, '0')} · ${card.dataset.title}`;
    mediaModes.hidden = !card.dataset.video;
    const index = visibleCards.indexOf(card);
    previous.disabled = index <= 0;
    next.disabled = index >= visibleCards.length - 1;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    setMode(card.dataset.video ? 'video' : 'image');
  };

  cards.forEach(card => card.addEventListener('click', () => openCard(card)));
  modeButtons.forEach(button => button.addEventListener('click', () => setMode(button.dataset.mediaMode)));
  previous.addEventListener('click', () => {
    const index = visibleCards.indexOf(currentCard);
    if (index > 0) openCard(visibleCards[index - 1]);
  });
  next.addEventListener('click', () => {
    const index = visibleCards.indexOf(currentCard);
    if (index < visibleCards.length - 1) openCard(visibleCards[index + 1]);
  });
  dialog.addEventListener('keydown', event => {
    if (event.target === video) return;
    if (event.key === 'ArrowLeft' && !previous.disabled) { event.preventDefault(); previous.click(); }
    if (event.key === 'ArrowRight' && !next.disabled) { event.preventDefault(); next.click(); }
  });
  dialog.addEventListener('close', stopVideo);
  video.addEventListener('error', () => {
    if (video.hidden || !video.getAttribute('src')) return;
    error.textContent = 'Не удалось загрузить видео. Можно посмотреть макет или повторить запуск.';
    error.hidden = false;
  });
})();
