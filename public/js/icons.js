// Minimal Lucide renderer using the generated icon subset in vendor/icons.js.
import { ICONS } from '../vendor/icons.js';

const attrs = obj => Object.entries(obj).map(([k, v]) => `${k}="${v}"`).join(' ');

/** SVG markup for a Lucide icon. */
export function icon(name, cls = '') {
  const node = ICONS[name];
  if (!node) return '';
  const children = node.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-${name} ${cls}" aria-hidden="true" focusable="false">${children}</svg>`;
}

/** Replace every <i data-lucide="name"> under `root` with its SVG. */
export function renderIcons(root = document) {
  root.querySelectorAll('i[data-lucide]').forEach(el => {
    const tpl = document.createElement('template');
    tpl.innerHTML = icon(el.dataset.lucide, el.getAttribute('class') || '');
    if (tpl.content.firstChild) el.replaceWith(tpl.content.firstChild);
  });
}
