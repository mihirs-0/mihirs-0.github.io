// Posts are stored as HTML; render only an allowlist of elements and attributes.
const DROP = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','TEMPLATE','NOSCRIPT','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','SELECT','TITLE','META','LINK','BASE','AUDIO','VIDEO','CANVAS']);
const ALLOWED = {P:['class'],BR:[],H2:['class'],H3:['class'],H4:['class'],STRONG:[],EM:[],U:[],S:[],SUP:[],SUB:[],A:['href','title'],BLOCKQUOTE:[],UL:[],OL:['start'],LI:['class'],PRE:[],CODE:[],HR:[],IMG:['src','alt','title','class'],FIGURE:[],FIGCAPTION:[]};
function safeUrl(v, image) {
  v = String(v || '').trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return true;
  if (image) return /^\/(?!\/)[^\s"'<>]*$/.test(v);
  return /^http:\/\/[^\s"'<>]+$/i.test(v) || /^mailto:[^\s"'<>]+$/i.test(v) || /^#[\w-]*$/.test(v) || /^\/(?!\/)[^\s"'<>]*$/.test(v);
}
function clean(node) {
  for (const el of [...node.childNodes]) {
    if (el.nodeType === 8) { el.remove(); continue; }
    if (el.nodeType !== 1) continue;
    if (DROP.has(el.tagName)) { el.remove(); continue; }
    const keep = ALLOWED[el.tagName];
    if (!keep) { clean(el); el.replaceWith(...el.childNodes); continue; }
    for (const a of [...el.attributes]) {
      const ok = keep.includes(a.name) && (a.name !== 'href' || safeUrl(a.value)) && (a.name !== 'src' || safeUrl(a.value, true)) && (a.name !== 'start' || /^\d{1,6}$/.test(a.value)) && (a.name !== 'class' || /^align-(center|right|justify)$/.test(a.value));
      if (!ok) el.removeAttribute(a.name);
    }
    if (el.tagName === 'A' && /^https?:/i.test(el.getAttribute('href') || '') && !/^https:\/\/mihirss\.com/i.test(el.getAttribute('href'))) {
      el.target = '_blank'; el.rel = 'noopener';
    }
    if (el.tagName === 'IMG') el.loading = 'lazy';
    clean(el);
  }
}
function niceDate(iso) {
  const d = new Date(iso + 'T12:00:00Z');
  return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
