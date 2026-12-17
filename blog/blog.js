// The blog's two tabs. Both lists are loaded up front, so changing tab swaps the
// list in place and updates the address; nothing else on the page moves.
const panels = { posts: document.querySelector('.posts'), shortform: document.querySelector('.feed') };
const titles = { posts: 'Blog', shortform: 'Shortform' };
const feed = panels.shortform;
const tabAt = () => /\/shortform(\.html)?$/.test(location.pathname) ? 'shortform' : 'posts';
let shown = null;
function showTab(tab) {
  if (tab === shown) return;
  for (const [name, panel] of Object.entries(panels)) {
    panel.hidden = name !== tab;
    panel.classList.toggle('swapped', shown !== null && name === tab);
  }
  for (const a of document.querySelectorAll('[data-tab]')) {
    const on = a.dataset.tab === tab;
    a.classList.toggle('here', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = titles[tab] + ' — Mihir Sahasrabudhe';
  shown = tab;
}
document.querySelector('.tabs').addEventListener('click', e => {
  const a = e.target.closest('a[data-tab]');
  if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (a.dataset.tab === shown) return;
  history.pushState(null, '', a.href);
  showTab(a.dataset.tab);
  scrollTo(0, 0);
});
addEventListener('popstate', () => showTab(tabAt()));
showTab(tabAt());

function note(text) {
  const p = document.createElement('p'); p.className = 'none'; p.textContent = text;
  feed.replaceChildren(p);
}
async function getJSON(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(path);
  return r.json();
}
function entry(post) {
  const el = document.createElement('article'); el.className = 'entry'; el.id = post.slug;
  const h = document.createElement('h2'), a = document.createElement('a');
  a.href = '#' + post.slug; a.textContent = post.title; h.append(a);
  const updated = (post.updated_timestamp || '').slice(0, 10);
  const d = document.createElement('span'); d.className = 'date';
  d.textContent = niceDate(post.date) + (updated && updated !== post.date ? ' · updated ' + niceDate(updated) : '');
  const doc = new DOMParser().parseFromString('<body>' + post.html + '</body>', 'text/html');
  clean(doc.body);
  const body = document.createElement('div'); body.className = 'body';
  body.append(...doc.body.childNodes);
  el.append(h, d, body);
  return el;
}

// Posts come from data/blog.json, written by the blog admin.
getJSON('/data/blog.json').then(({ posts = [] }) => {
  for (const p of posts) {
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = '/blog/post.html?p=' + encodeURIComponent(p.slug);
    const h = document.createElement('h3'); h.textContent = p.title;
    const d = document.createElement('span');
    d.textContent = new Date(p.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    a.append(h, d); li.append(a); panels.posts.append(li);
  }
}).catch(() => {});

// Shortform entries come from data/shortform.json, newest first. Each is shown in
// full and has a permanent link: /blog/shortform.html#<slug>.
(async () => {
  try {
    const { posts } = await getJSON('/data/shortform.json');
    if (!posts.length) return note('Nothing here yet.');
    const loaded = await Promise.allSettled(posts.map(p => getJSON('/data/shortform/' + p.slug + '.json')));
    const entries = loaded.filter(r => r.status === 'fulfilled').map(r => entry(r.value));
    if (!entries.length) throw new Error();
    feed.replaceChildren(...entries);
    // The linked entry did not exist when the page opened, so go to it now.
    if (shown === 'shortform' && location.hash.length > 1) { const to = location.hash; history.replaceState(null, '', location.pathname); location.replace(to); }
  } catch { note('Shortform could not be loaded. Try again in a moment.'); }
})();
