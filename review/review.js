/* =========================================================
   시안 검토 모드
   - 영역마다 [+ 메모] 버튼: 빼고 싶어요 / 넣고 싶어요 / 바꿔 주세요 / 기타 의견
   - 빨간 점: data-todo 속성이 붙은 곳 (실제 정보로 바꾸거나 확인해야 할 곳)
   - 메모 보내기: 메모 내용 + "메모 위치 보기" 링크를 카카오톡 등으로 공유
     → 받은 사람이 링크를 열면 메모가 해당 영역에 그대로 표시됩니다.
   메모는 이 브라우저(기기)에만 저장되므로, 다른 사람에게 전달할 때는 "보내기"를 사용합니다.
   시안 확정 후 실제 사이트에서는 review.css / review.js 연결을 지우면 됩니다.
   ========================================================= */
(function () {
  'use strict';

  var PAGE = document.documentElement.getAttribute('data-review') || '시안';
  var SITE = '아트판넬(주)';
  var KEY = 'hg-review:' + PAGE;
  var INTRO_KEY = 'hg-review:intro-seen';
  var ALL = '__all';
  var TYPES = [
    { id: 'del', label: '빼고 싶어요', cls: '' },
    { id: 'add', label: '넣고 싶어요', cls: 'rv-tag--add' },
    { id: 'edit', label: '바꿔 주세요', cls: 'rv-tag--edit' },
    { id: 'etc', label: '기타 의견', cls: 'rv-tag--etc' }
  ];

  /* ---------- 저장소 (실패해도 동작하도록) ---------- */
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 불가 환경 */ }
  }

  var state = load(KEY, null) || {};
  state.memos = state.memos || [];
  state.todoDone = state.todoDone || {};
  if (state.dots === undefined) state.dots = true;
  function persist() { save(KEY, state); }

  /* ---------- 유틸 ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function fmt(t) {
    var d = new Date(t);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function typeOf(id) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === id) return TYPES[i];
    return TYPES[3];
  }
  function b64enc(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  var toastTimer;
  function toast(msg) {
    var old = document.querySelector('.rv-toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'rv-toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, 2800);
  }
  function flashTo(el) {
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('rv-flash');
    void el.offsetWidth;
    el.classList.add('rv-flash');
    setTimeout(function () { el.classList.remove('rv-flash'); }, 1700);
  }

  document.body.classList.add('rv-on');

  /* ---------- 영역(섹션) 등록 ---------- */
  var sections = [];
  var secMap = {};
  document.querySelectorAll('main > section, body > footer').forEach(function (el, i) {
    var h2 = el.querySelector('h2');
    var name = el.getAttribute('data-rv-name') ||
      (h2 ? h2.textContent.replace(/\s+/g, ' ').trim() : '') || ('영역 ' + (i + 1));
    var key = el.id || el.getAttribute('data-rv-name') || ('sec' + i);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rv-add';
    btn.addEventListener('click', function () { openSection(key); });
    el.classList.add('rv-sec');
    el.appendChild(btn);
    var sec = { key: key, name: name, el: el, btn: btn, order: i };
    sections.push(sec);
    secMap[key] = sec;
  });
  secMap[ALL] = { key: ALL, name: '전체 의견', el: null, order: 999 };

  function secName(key) { return secMap[key] ? secMap[key].name : key; }
  function openMemos(key) {
    return state.memos.filter(function (m) { return (key == null || m.sec === key) && !m.done; });
  }

  /* ---------- 빨간 점 ---------- */
  var todos = [];
  document.querySelectorAll('[data-todo]').forEach(function (el, i) {
    var text = el.getAttribute('data-todo');
    var key = i + ':' + text;
    if (getComputedStyle(el).position === 'static') el.classList.add('rv-todo-host');
    var dot = document.createElement('span');
    dot.className = 'rv-dot';
    dot.setAttribute('role', 'button');
    dot.setAttribute('tabindex', '0');
    dot.setAttribute('aria-label', '반영할 곳: ' + text);
    dot.innerHTML = '<span class="rv-dot__tip">' + esc(text) + '</span>';
    var toggle = function (e) {
      e.preventDefault();
      e.stopPropagation();
      var open = dot.classList.contains('is-open');
      document.querySelectorAll('.rv-dot.is-open').forEach(function (d) { d.classList.remove('is-open'); });
      if (!open) dot.classList.add('is-open');
    };
    dot.addEventListener('click', toggle);
    dot.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') toggle(e); });
    el.appendChild(dot);
    todos.push({ key: key, text: text, el: el, dot: dot });
  });
  // 화면 가장자리에서 잘리는 점은 요소 안쪽으로 옮김
  function placeDots() {
    var vw = document.documentElement.clientWidth;
    todos.forEach(function (t) {
      t.dot.classList.remove('rv-dot--in');
      var r = t.dot.getBoundingClientRect();
      if (r.width && (r.right > vw - 2 || r.top + window.scrollY < 2)) t.dot.classList.add('rv-dot--in');
    });
  }
  var placeTimer;
  window.addEventListener('resize', function () { clearTimeout(placeTimer); placeTimer = setTimeout(placeDots, 150); });
  window.addEventListener('load', placeDots);
  placeDots();

  document.addEventListener('click', function () {
    document.querySelectorAll('.rv-dot.is-open').forEach(function (d) { d.classList.remove('is-open'); });
  });

  /* ---------- 하단 툴바 ---------- */
  var bar = document.createElement('div');
  bar.className = 'rv-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '시안 검토 도구');
  bar.innerHTML =
    '<span class="rv-bar__tag">검토 모드 · ' + esc(PAGE) + '</span>' +
    '<a href="../index.html" title="시안 선택 화면으로">← 시안</a>' +
    '<button type="button" data-act="dots" aria-pressed="true" title="반영할 곳 빨간 점 보이기/숨기기"><span class="rv-bar__dotico"></span>빨간 점</button>' +
    '<button type="button" data-act="list">메모 <span class="rv-count">0</span></button>' +
    '<button type="button" data-act="help" aria-label="사용법">?</button>' +
    '<button type="button" data-act="send" class="rv-bar__send">보내기</button>';
  document.body.appendChild(bar);
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'dots') { state.dots = !state.dots; persist(); render(); toast(state.dots ? '빨간 점을 표시합니다.' : '빨간 점을 숨겼습니다.'); }
    if (act === 'list') openList();
    if (act === 'help') openHelp();
    if (act === 'send') openSend();
  });

  /* ---------- 화면 갱신 ---------- */
  function render() {
    sections.forEach(function (s) {
      var n = openMemos(s.key).length;
      s.btn.classList.toggle('has-memo', n > 0);
      s.btn.textContent = n > 0 ? '메모 ' + n : '+ 메모';
      s.btn.setAttribute('aria-label', s.name + ' 영역 메모' + (n ? ' ' + n + '개' : ' 남기기'));
    });
    todos.forEach(function (t) { t.dot.classList.toggle('is-done', !!state.todoDone[t.key]); });
    document.body.classList.toggle('rv-hide-dots', !state.dots);
    bar.querySelector('[data-act="dots"]').setAttribute('aria-pressed', String(state.dots));
    bar.querySelector('.rv-count').textContent = openMemos(null).length;
  }

  /* ---------- 모달 공통 ---------- */
  var overlay = null;
  var lastFocus = null;
  function openModal(html, wide) {
    closeModal();
    lastFocus = document.activeElement;
    overlay = document.createElement('div');
    overlay.className = 'rv-overlay';
    overlay.innerHTML = '<div class="rv-modal' + (wide ? ' rv-modal--wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
    overlay.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeModal); });
    document.body.appendChild(overlay);
    var f = overlay.querySelector('textarea, .rv-x');
    if (f) f.focus({ preventScroll: true });
    return overlay.querySelector('.rv-modal');
  }
  function closeModal() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  function head(title, sub) {
    return '<div class="rv-modal__head"><div><h3>' + esc(title) + '</h3>' + (sub ? '<p>' + sub + '</p>' : '') +
      '</div><button type="button" class="rv-x" data-close aria-label="닫기">×</button></div>';
  }

  function memoItem(m, showSec) {
    var t = typeOf(m.type);
    return '<li class="rv-item' + (m.done ? ' is-done' : '') + '" data-id="' + esc(m.id) + '">' +
      '<div class="rv-item__top"><span class="rv-tag ' + t.cls + '">' + t.label + '</span>' +
      (showSec ? '<button type="button" class="rv-item__sec" data-goto="' + esc(m.sec) + '">' + esc(secName(m.sec)) + '</button>' : '') +
      '<span class="rv-item__time">' + fmt(m.at) + '</span></div>' +
      '<div class="rv-item__text">' + esc(m.text) + '</div>' +
      '<div class="rv-item__ops"><label><input type="checkbox" data-done' + (m.done ? ' checked' : '') + ' /> 반영 완료</label>' +
      '<button type="button" class="rv-link" data-del>삭제</button></div></li>';
  }
  function bindItems(root, rerender) {
    root.querySelectorAll('.rv-item').forEach(function (li) {
      var id = li.getAttribute('data-id');
      var m = state.memos.filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      li.querySelector('[data-done]').addEventListener('change', function (e) {
        m.done = e.target.checked; persist(); render(); rerender();
      });
      li.querySelector('[data-del]').addEventListener('click', function () {
        if (!confirm('이 메모를 삭제할까요?')) return;
        state.memos = state.memos.filter(function (x) { return x.id !== id; });
        persist(); render(); rerender();
      });
      var g = li.querySelector('[data-goto]');
      if (g) g.addEventListener('click', function () {
        var s = secMap[m.sec];
        closeModal();
        if (s && s.el) flashTo(s.el);
      });
    });
  }

  /* ---------- 영역 메모 작성 ---------- */
  function openSection(key) {
    var s = secMap[key];
    var list = state.memos.filter(function (m) { return m.sec === key; });
    var radios = TYPES.map(function (t, i) {
      return '<label><input type="radio" name="rv-type" value="' + t.id + '"' + (i === 2 ? ' checked' : '') + ' /><span>' + t.label + '</span></label>';
    }).join('');
    var modal = openModal(
      head(key === ALL ? '전체 의견 남기기' : '‘' + s.name + '’ 영역 메모', key === ALL ? '홈페이지 전체에 대한 의견을 적어 주세요.' : '이 영역에서 빼고 싶은 것, 넣고 싶은 것을 적어 주세요.') +
      (list.length ? '<ul class="rv-list">' + list.map(function (m) { return memoItem(m, false); }).join('') + '</ul>' : '') +
      '<form class="rv-form">' +
      '<fieldset class="rv-types"><legend>어떤 의견인가요?</legend>' + radios + '</fieldset>' +
      '<textarea class="rv-textarea" name="text" placeholder="예) 이 부분은 빼 주세요 / 공장 사진을 넣어 주세요 / 전화번호는 031-000-0000 으로" required></textarea>' +
      '<div class="rv-actions"><button type="submit" class="rv-btn rv-btn--red rv-btn--block">메모 저장</button></div>' +
      '</form>'
    );
    bindItems(modal, function () { openSection(key); });
    modal.querySelector('.rv-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var text = this.text.value.trim();
      if (!text) { toast('메모 내용을 적어 주세요.'); this.text.focus(); return; }
      var type = (this.querySelector('input[name="rv-type"]:checked') || {}).value || 'etc';
      state.memos.push({ id: uid(), sec: key, type: type, text: text, at: Date.now(), done: false });
      persist(); render(); closeModal();
      toast('메모를 저장했어요. 다 적으셨으면 아래 [보내기]를 눌러 주세요.');
    });
  }

  /* ---------- 전체 메모 · 반영할 곳 목록 ---------- */
  function openList() {
    var memos = state.memos.slice().sort(function (a, b) {
      return (secMap[a.sec] ? secMap[a.sec].order : 998) - (secMap[b.sec] ? secMap[b.sec].order : 998) || a.at - b.at;
    });
    var todoLeft = todos.filter(function (t) { return !state.todoDone[t.key]; }).length;
    var html = head('검토 메모 · ' + PAGE, '메모를 누르면 해당 영역으로 이동합니다.') +
      '<p class="rv-group-title">남긴 메모 (' + openMemos(null).length + '개 남음 / 전체 ' + memos.length + '개)</p>' +
      (memos.length ? '<ul class="rv-list">' + memos.map(function (m) { return memoItem(m, true); }).join('') + '</ul>'
        : '<p class="rv-empty">아직 남긴 메모가 없어요.<br />각 영역 오른쪽 위의 [+ 메모] 버튼을 눌러 보세요.</p>') +
      '<button type="button" class="rv-btn rv-btn--ghost rv-btn--block" data-all>+ 전체 의견 남기기</button>' +
      '<p class="rv-group-title" style="margin-top:24px"><span class="rv-mini-dot"></span>빨간 점 · 반영할 곳 (' + todoLeft + '곳 남음)</p>' +
      '<div class="rv-todos">' + todos.map(function (t, i) {
        var done = !!state.todoDone[t.key];
        return '<label class="rv-todo' + (done ? ' is-done' : '') + '"><input type="checkbox" data-todo-i="' + i + '"' + (done ? ' checked' : '') + ' />' +
          '<span>' + esc(t.text) + '</span><button type="button" class="rv-link" data-todo-go="' + i + '">위치 보기</button></label>';
      }).join('') + '</div>' +
      '<div class="rv-actions"><button type="button" class="rv-btn rv-btn--red rv-btn--block" data-send>메모 보내기</button></div>';
    var modal = openModal(html, true);
    bindItems(modal, openList);
    modal.querySelector('[data-all]').addEventListener('click', function () { openSection(ALL); });
    modal.querySelector('[data-send]').addEventListener('click', openSend);
    modal.querySelectorAll('[data-todo-i]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var t = todos[+cb.getAttribute('data-todo-i')];
        if (cb.checked) state.todoDone[t.key] = true; else delete state.todoDone[t.key];
        persist(); render(); openList();
      });
    });
    modal.querySelectorAll('[data-todo-go]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        var t = todos[+b.getAttribute('data-todo-go')];
        closeModal();
        flashTo(t.el);
        setTimeout(function () { t.dot.classList.add('is-open'); }, 500);
      });
    });
  }

  /* ---------- 보내기 ---------- */
  function buildShare() {
    var memos = state.memos.slice().sort(function (a, b) {
      return (secMap[a.sec] ? secMap[a.sec].order : 998) - (secMap[b.sec] ? secMap[b.sec].order : 998) || a.at - b.at;
    });
    var lines = ['[' + SITE + ' 홈페이지 ' + PAGE + ' 검토 메모]', '총 ' + memos.length + '개', ''];
    var cur = null;
    memos.forEach(function (m) {
      if (m.sec !== cur) { cur = m.sec; lines.push('■ ' + secName(m.sec)); }
      lines.push('- (' + typeOf(m.type).label + ') ' + m.text.replace(/\n+/g, ' ') + (m.done ? ' [반영 완료]' : ''));
    });
    var payload = { p: PAGE, m: memos.map(function (m) { return [m.id, m.sec, m.type, m.text, m.at, m.done ? 1 : 0]; }) };
    var url = location.href.split('#')[0] + '#memo=' + b64enc(JSON.stringify(payload));
    lines.push('', '▶ 홈페이지에서 메모 위치 보기', url);
    return lines.join('\n');
  }
  function copyText(text, ta) {
    var done = function () { toast('복사했어요. 카카오톡이나 문자에 붙여넣기 해서 보내 주세요.'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else fallback();
    function fallback() {
      ta.removeAttribute('readonly'); ta.select(); ta.setSelectionRange(0, text.length);
      try { document.execCommand('copy'); done(); } catch (e) { toast('내용을 길게 눌러 직접 복사해 주세요.'); }
      ta.setAttribute('readonly', '');
    }
  }
  function openSend() {
    if (!state.memos.length) {
      toast('아직 남긴 메모가 없어요. 각 영역의 [+ 메모]를 눌러 적어 주세요.');
      return;
    }
    var text = buildShare();
    var canShare = !!navigator.share;
    var modal = openModal(
      head('메모 보내기', '아래 내용을 카카오톡이나 문자로 보내 주세요.<br />함께 가는 링크를 열면 메모가 홈페이지의 해당 위치에 표시됩니다.') +
      '<textarea class="rv-textarea" readonly style="min-height:200px;font-size:14px">' + esc(text) + '</textarea>' +
      '<div class="rv-actions">' +
      (canShare ? '<button type="button" class="rv-btn rv-btn--red rv-btn--block" data-share>카카오톡 · 문자로 공유하기</button>' : '') +
      '<button type="button" class="rv-btn ' + (canShare ? 'rv-btn--ghost' : 'rv-btn--red') + ' rv-btn--block" data-copy>내용 복사하기</button>' +
      '</div>', true);
    var ta = modal.querySelector('textarea');
    modal.querySelector('[data-copy]').addEventListener('click', function () { copyText(text, ta); });
    var sh = modal.querySelector('[data-share]');
    if (sh) sh.addEventListener('click', function () {
      navigator.share({ title: SITE + ' 홈페이지 ' + PAGE + ' 검토 메모', text: text }).catch(function () { /* 취소 */ });
    });
  }

  /* ---------- 사용법 ---------- */
  function openHelp() {
    var modal = openModal(
      head('홈페이지 시안 검토 방법', esc(SITE) + ' 홈페이지 ' + esc(PAGE) + '입니다. 편하게 의견을 남겨 주세요.') +
      '<ol class="rv-steps">' +
      '<li><div>각 영역 오른쪽 위의 <b>[+ 메모]</b>를 눌러 <b>빼고 싶은 것 · 넣고 싶은 것 · 바꿀 것</b>을 적어 주세요.</div></li>' +
      '<li><div><span class="rv-inline-dot"></span> <b>빨간 점</b>은 아직 임시 정보라 실제 내용으로 바꿔야 하는 곳입니다. 눌러 보면 무엇이 필요한지 나와요.</div></li>' +
      '<li><div>다 적으셨으면 아래 <b>[보내기]</b>를 눌러 카카오톡으로 보내 주세요.</div></li>' +
      '</ol>' +
      '<div class="rv-actions"><button type="button" class="rv-btn rv-btn--block" data-close>시작하기</button></div>'
    );
    return modal;
  }

  /* ---------- 받은 메모 불러오기 (#memo=...) ---------- */
  function importFromHash() {
    var m = location.hash.match(/^#memo=([A-Za-z0-9_-]+)/);
    if (!m) return false;
    try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) { /* 무시 */ }
    var data;
    try { data = JSON.parse(b64dec(m[1])); } catch (e) { toast('메모 링크를 읽지 못했어요. 링크가 잘렸는지 확인해 주세요.'); return true; }
    var have = {};
    state.memos.forEach(function (x) { have[x.id] = true; });
    var added = 0;
    (data.m || []).forEach(function (r) {
      if (have[r[0]]) return;
      state.memos.push({ id: r[0], sec: r[1], type: r[2], text: r[3], at: r[4], done: !!r[5] });
      added++;
    });
    persist(); render();
    openList();
    toast(added ? '받은 메모 ' + added + '개를 불러왔어요.' : '이미 불러온 메모예요.');
    return true;
  }

  render();
  if (!importFromHash() && !load(INTRO_KEY, false)) {
    save(INTRO_KEY, true);
    openHelp();
  }
})();
