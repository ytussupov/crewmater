/* Crewmater: chat button for a company's own site. <script src="https://SITE/widget.js" data-chat="TOKEN" defer></script> */
(function () {
  var s = document.currentScript, t = s && s.getAttribute('data-chat'); if (!t || !/^[0-9a-f]{16}$/.test(t)) return;
  var base = new URL(s.src).origin, open = false, f, b = document.createElement('button'), text = s.getAttribute('data-text') || 'Написать нам';
  b.type = 'button'; b.textContent = text; b.setAttribute('aria-expanded', 'false'); b.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483000;padding:14px 20px;border:0;border-radius:12px;background:#06363d;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(6,54,61,.3)';
  b.onclick = function () { open = !open; if (!f) { f = document.createElement('iframe'); f.src = base + '/c/' + t; f.title = text; f.style.cssText = 'position:fixed;right:20px;bottom:84px;z-index:2147483000;width:min(390px,calc(100vw - 40px));height:min(620px,calc(100vh - 110px));border:1px solid #d5e2e1;border-radius:14px;background:#fff;box-shadow:0 14px 44px rgba(6,54,61,.28)'; document.body.appendChild(f); } f.style.display = open ? 'block' : 'none'; b.textContent = open ? 'Закрыть' : text; b.setAttribute('aria-expanded', String(open)); };
  document.body.appendChild(b);
})();
