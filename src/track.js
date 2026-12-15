// GA4-style dataLayer helper. Events are pushed to window.dataLayer; add ?debug=1 to see them on screen.
export function track(event, params = {}) {
  const payload = { event, ...params, ts: new Date().toISOString() };
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
  const panel = document.getElementById('debug-log');
  if (panel) {
    const li = document.createElement('li');
    li.textContent = JSON.stringify(payload);
    panel.prepend(li);
  }
  return payload;
}

export function initDebug() {
  const on = new URLSearchParams(location.search).get('debug') === '1';
  if (!on) return false;
  const box = document.createElement('aside');
  box.className = 'debug';
  box.setAttribute('aria-label', 'dataLayer debug panel');
  box.innerHTML = '<strong>dataLayer (debug=1)</strong><ol id="debug-log"></ol>';
  document.body.appendChild(box);
  (window.dataLayer || []).forEach((e) => { const li = document.createElement('li'); li.textContent = JSON.stringify(e); box.querySelector('ol').prepend(li); });
  return true;
}
