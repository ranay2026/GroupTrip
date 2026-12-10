// DOM helpers. Text is only ever inserted as text nodes (never innerHTML).

/** Return the URL when it is a well-formed https:// URL, otherwise null. Pure and testable. */
export function safeUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!/^https:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' || !u.hostname) return null;
    return u.href;
  } catch {
    return null;
  }
}

const BOOLEAN_ATTRS = new Set(['disabled', 'checked', 'selected', 'required', 'readonly', 'hidden', 'open', 'multiple']);

/**
 * el('p', { class: 'x', onclick: fn }, 'text', otherNode)
 * Children are strings, numbers, Nodes, arrays or null/false (skipped). Strings become text nodes.
 */
export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'value') node.value = value;
      else if (BOOLEAN_ATTRS.has(key)) {
        if (value) node.setAttribute(key, '');
      } else node.setAttribute(key, String(value));
    }
  }
  appendAll(node, children);
  return node;
}

export function appendAll(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) appendAll(node, child);
    else if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
  return node;
}

export function text(value) {
  return document.createTextNode(value === null || value === undefined ? '' : String(value));
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

/** An anchor for https:// URLs only. Anything else becomes a plain text node. */
export function safeLink(url, label) {
  const safe = safeUrl(url);
  if (!safe) return document.createTextNode(label === undefined ? String(url ?? '') : String(label));
  return el('a', { href: safe, rel: 'noopener noreferrer' }, label === undefined ? safe : label);
}

/** Visually hidden text for screen readers. */
export function srOnly(value) {
  return el('span', { class: 'visually-hidden' }, value);
}

/** Decorative glyph (hidden from assistive tech). Always pair it with real words. */
export function glyph(char) {
  return el('span', { class: 'glyph', 'aria-hidden': 'true' }, char);
}
