// Written by scripts/site.ts. Counts this visit on Folio's own server: the page and
// where the visitor came from. No cookies, nothing kept in the browser.
(function () {
  if (!/(^|\.)folioiraq\.com$/.test(location.hostname)) return;
  var q = new URLSearchParams(location.search);
  var from = q.get('ref') || q.get('utm_source') || document.referrer || '';
  var url = '/hit?p=' + encodeURIComponent(location.pathname) + '&s=' + encodeURIComponent(from);
  try { fetch(url, { keepalive: true, credentials: 'omit' }).catch(function () {}); } catch (e) {}
})();
