/** 安全 DOM 建立工具：動態文字一律走 textContent，不拼 innerHTML。 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function icon(name: string, className: string, color?: string): HTMLElement {
  const i = el('i', className);
  i.dataset.lucide = name;
  if (color) i.style.color = color;
  return i;
}
