/**
 * h('button', { class: 'x', onclick, 'aria-label': 'Pause' }, child, 'text')
 * Strings starting with "<svg" are parsed as SVG markup (our icons).
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    if (typeof child === 'string' && child.startsWith('<svg')) el.insertAdjacentHTML('beforeend', child);
    else el.append(child instanceof Node ? child : String(child));
  }
}

/** Replace an element's children. */
export function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

/** Set text only when it changed (avoids needless layout and screen-reader chatter). */
export function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
