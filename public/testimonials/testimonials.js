const menuButton = document.getElementById('menu-button');
const nav = document.getElementById('main-nav');
menuButton.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(open));
});

const cards = [...document.querySelectorAll('.quote-card')];
const filters = [...document.querySelectorAll('.filter')];
const resultsLine = document.getElementById('results-line');
const noResults = document.getElementById('no-results');
filters.forEach(button => button.addEventListener('click', () => {
  const selected = button.dataset.filter;
  let visible = 0;
  filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  cards.forEach(card => {
    const show = selected === 'all' || card.dataset.category === selected;
    card.hidden = !show;
    if (show) visible += 1;
  });
  noResults.classList.toggle('visible', visible === 0);
  resultsLine.textContent = selected === 'all' ? 'Showing all 13 testimonials' : `Showing ${visible} ${visible === 1 ? 'testimonial' : 'testimonials'}`;
}));

cards.forEach(card => {
  const body = card.querySelector('.quote-body');
  const button = card.querySelector('.expand-button');
  if (body.textContent.trim().length < 180) button.hidden = true;
  button.addEventListener('click', () => {
    const expanded = card.classList.toggle('is-expanded');
    button.setAttribute('aria-expanded', String(expanded));
    button.innerHTML = expanded ? 'Show less <span class="arrow" aria-hidden="true"></span>' : 'Read full quote <span class="arrow" aria-hidden="true"></span>';
  });
});
