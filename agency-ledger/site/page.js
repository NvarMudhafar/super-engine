// Written by scripts/site.ts. On phones, shows the bottom bar (Start free trial,
// WhatsApp) once the hero's own button has scrolled out of view.
(function () {
  var bar = document.querySelector('.stick');
  var cta = document.querySelector('.hero .ctas');
  if (!bar || !cta || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('js-stick');
  new IntersectionObserver(function (entries) {
    var e = entries[0];
    bar.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0);
  }).observe(cta);
})();
