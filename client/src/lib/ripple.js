// Adds a soft ripple where you click on any `.btn` (or element with data-ripple).
// One listener for the whole page, so no component needs extra code.

export function installRipple() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('.btn, [data-ripple]') : null;
      if (!target || target.matches(':disabled')) return;
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2.2;
      const dot = document.createElement('span');
      dot.className = 'ripple';
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.left = `${event.clientX - rect.left - size / 2}px`;
      dot.style.top = `${event.clientY - rect.top - size / 2}px`;
      if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
      if (getComputedStyle(target).overflow === 'visible') target.style.overflow = 'hidden';
      target.appendChild(dot);
      dot.addEventListener('animationend', () => dot.remove(), { once: true });
    },
    { passive: true },
  );
}
