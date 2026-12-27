/* Página de calendario completo */
(() => {
  const { $, $$, eventItem, emptyState, errorState } = UI;
  UI.initHeader();
  DataStore.get('profile').then(p => { UI.applySectionTitles(p); UI.applySpacing(p); }).catch(console.error);

  const listEl = $('[data-list="calendar"]');
  const yearSel = $('.year-select');
  const chips = $$('.chip');
  let data = null;
  let filter = 'upcoming';

  function render() {
    const year = yearSel.value;
    let items = data[filter];
    if (year) items = items.filter(c => c.date.startsWith(year));
    listEl.innerHTML = items.length
      ? items.map(eventItem).join('')
      : emptyState(filter === 'upcoming' ? 'New dates will be announced soon.' : 'No performances match this filter.');
  }

  DataStore.concerts().then(d => {
    data = d;
    const years = [...new Set(d.all.map(c => c.date.slice(0, 4)))].sort().reverse();
    yearSel.insertAdjacentHTML('beforeend', years.map(y => `<option value="${y}">${y}</option>`).join(''));
    render();
  }).catch(err => errorState(listEl, err));

  chips.forEach(ch => ch.addEventListener('click', () => {
    filter = ch.dataset.filter;
    chips.forEach(c => {
      const on = c === ch;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-selected', on);
    });
    if (data) render();
  }));
  yearSel.addEventListener('change', () => data && render());
})();
