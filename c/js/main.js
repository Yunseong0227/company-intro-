(function () {
  // Mobile nav
  var toggle = document.getElementById('navToggle');
  var nav = document.getElementById('nav');
  var setNav = function (open) {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  };
  toggle.addEventListener('click', function () { setNav(!nav.classList.contains('is-open')); });
  nav.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { setNav(false); }); });

  // Showcase: duplicate items so the list loops seamlessly
  var track = document.getElementById('showcaseTrack');
  var showcase = track.closest('.showcase');
  Array.prototype.slice.call(track.children).forEach(function (li) {
    var clone = li.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    track.appendChild(clone);
  });
  // Touch devices: tap to pause / resume
  showcase.addEventListener('touchstart', function () { showcase.classList.toggle('is-paused'); }, { passive: true });

  // Gallery filter
  var filters = document.querySelectorAll('.filters button');
  var items = document.querySelectorAll('.gallery li');
  filters.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var f = btn.getAttribute('data-filter');
      filters.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
      items.forEach(function (li) {
        li.classList.toggle('is-hidden', f !== 'all' && li.getAttribute('data-cat') !== f);
      });
    });
  });

  // Contact form (front-end only — connect to a form/email service when deploying)
  var form = document.getElementById('contactForm');
  var msg = document.getElementById('formMsg');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    msg.className = 'form__msg';
    if (!form.name.value.trim() || !form.phone.value.trim()) {
      msg.textContent = '성함과 연락처를 입력해 주세요.';
      msg.classList.add('is-error');
      return;
    }
    if (!form.agree.checked) {
      msg.textContent = '개인정보 수집 및 이용에 동의해 주세요.';
      msg.classList.add('is-error');
      return;
    }
    msg.textContent = '문의가 접수되었습니다. 빠르게 연락드리겠습니다.';
    msg.classList.add('is-ok');
    form.reset();
  });
})();
