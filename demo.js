const records = [
  { name: 'Midnight Orchid', category: 'Botanical' },
  { name: 'Glacier Fern', category: 'Botanical' },
  { name: 'Europa Relay', category: 'Space' },
  { name: 'Copper Telescope', category: 'Space' },
  { name: 'Maple Caliper', category: 'Workshop' },
  { name: 'Bench Lantern', category: 'Workshop' }
];
const key = 'brandon-cobb-collection-favorites';
const search = document.querySelector('#search');
const category = document.querySelector('#category');
const favorites = document.querySelector('#favorites');
const list = document.querySelector('#items');
const status = document.querySelector('#status');
let saved = new Set();
try {
  const stored = JSON.parse(localStorage.getItem(key) || '[]');
  if (Array.isArray(stored)) saved = new Set(stored);
} catch {
  // The demo remains usable when the browser blocks storage.
}

function render() {
  const query = search.value.trim().toLowerCase();
  const results = records.filter(record =>
    record.name.toLowerCase().includes(query) &&
    (!category.value || record.category === category.value) &&
    (!favorites.checked || saved.has(record.name))
  );
  const focusedName = list.contains(document.activeElement)
    ? document.activeElement.dataset.record : undefined;
  const rows = results.map(record => {
    const row = document.createElement('li');
    const name = document.createElement('strong');
    const detail = document.createElement('span');
    const action = document.createElement('button');
    name.textContent = record.name;
    detail.textContent = record.category;
    action.textContent = 'Favorite';
    action.dataset.record = record.name;
    action.setAttribute('aria-label', 'Favorite ' + record.name);
    action.setAttribute('aria-pressed', String(saved.has(record.name)));
    action.addEventListener('click', () => {
      if (saved.has(record.name)) saved.delete(record.name);
      else saved.add(record.name);
      try {
        localStorage.setItem(key, JSON.stringify([...saved]));
      } catch {
        // Favorites still work for the current page.
      }
      render();
    });
    row.append(name, detail, action);
    return row;
  });
  list.replaceChildren(...rows);
  status.textContent = results.length ? results.length + ' matching items' : 'No matching items';
  if (focusedName) {
    const buttons = [...list.querySelectorAll('button')];
    (buttons.find(button => button.dataset.record === focusedName) || buttons[0] || favorites).focus();
  }
}
search.addEventListener('input', render);
category.addEventListener('change', render);
favorites.addEventListener('change', render);
render();

