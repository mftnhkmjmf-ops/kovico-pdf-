"use strict";

const viewport = $('view');
const stack = $('paperStack');
const papers = new Map();
let orderedPapers = [];
let zoom = 100, fitMode = 'page', ignoreTop = null, scrollFrame = 0;
let gesture, zoomTimer;
const pendingRenders = new Set();
let rendering = 0;

function dimensions(page) {
 let [width, height] = page.size;
 let rotation = 0;
 for (const edit of page.edits) {
  const next = edit.rotation ?? 0;
  if ((rotation - next) % 180) [width, height] = [height, width];
  rotation = next;
  if (edit.kind === 'crop') {
   width *= Math.abs(edit.end[0] - edit.start[0]);
   height *= Math.abs(edit.end[1] - edit.start[1]);
  }
 }
 if ((rotation - page.rotation) % 180) [width, height] = [height, width];
 return [width, height];
}

function layout() {
 const css = getComputedStyle(viewport);
 const width = Math.max(48, viewport.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 2);
 const height = Math.max(48, viewport.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom));
 for (const record of orderedPapers) {
  const ratio = record.ratio;
  const fitted = fitMode === 'width' ? width : Math.min(width, height * ratio);
  const pageWidth = Math.max(12, fitted * zoom / 100);
  record.element.style.width = Math.round(pageWidth) + 'px';
  record.element.style.height = Math.round(pageWidth / ratio) + 'px';
 }
}
new ResizeObserver(layout).observe(viewport);

function newPaper(id) {
 const element = document.createElement('article');
 const image = document.createElement('img');
 const overlay = document.createElement('canvas');
 element.className = 'paper';
 element.dataset.pageId = id;
 image.draggable = false;
 overlay.setAttribute('aria-hidden', 'true');
 element.append(image, overlay);
 return {element, image, overlay, version:0, url:null, pixels:0, visible:false, rendering:false};
}
function releaseImage(record) {
 if (record.url) URL.revokeObjectURL(record.url);
 record.image.removeAttribute('src');
 record.url = null;
 record.pixels = 0;
}
const visiblePages = new IntersectionObserver(entries => {
 for (const {target, isIntersecting} of entries) {
  const record = papers.get(Number(target.dataset.pageId));
  if (!record || record.element !== target) continue;
  record.visible = isIntersecting;
  if (isIntersecting) pendingRenders.add(record);
  else if (Math.abs(record.index - selected) > 12 && record.url) releaseImage(record);
 }
 drainRenders();
}, {root:viewport, rootMargin:'450px 90%'});

function renderContinuous() {
 const ids = new Set(data.pages.map(page => page.id));
 for (const [id, record] of papers) {
  if (ids.has(id)) continue;
  record.version++;
  pendingRenders.delete(record);
  visiblePages.unobserve(record.element);
  record.element.remove();
  releaseImage(record);
  papers.delete(id);
 }
 orderedPapers = data.pages.map((page, index) => {
  let record = papers.get(page.id);
  if (!record) {
   record = newPaper(page.id);
   papers.set(page.id, record);
   visiblePages.observe(record.element);
  }
  record.index = index;
  record.image.alt = (index + 1) + '페이지';
  const key = JSON.stringify([page.rotation, page.edits]);
  if (record.key !== key) {
   const [width, height] = dimensions(page);
   record.ratio = width / height;
   record.key = key;
   record.version++;
   releaseImage(record);
   if (record.visible) pendingRenders.add(record);
  }
  record.page = page;
  if (stack.children[index] !== record.element) stack.insertBefore(record.element, stack.children[index] || null);
  return record;
 });
 layout();
 drainRenders();
}

function rasterWidth(record) {
 return Math.min(2600, Math.max(900, Math.ceil(record.element.clientWidth * Math.min(devicePixelRatio, 2) / 300) * 300));
}

function drainRenders() {
 if (rendering >= 2 || !pendingRenders.size) return;
 const records = [...pendingRenders].sort((a,b) => Math.abs(a.index-selected) - Math.abs(b.index-selected));
 for (const record of records) {
  if (rendering >= 2) break;
  if (record.rendering) continue;
  pendingRenders.delete(record);
  if (!record.visible || papers.get(record.page.id) !== record) continue;
  const width = rasterWidth(record);
  if (record.pixels >= width) continue;
  record.rendering = true;
  rendering++;
  const version = record.version;
  api('render', {pages:[record.page], width}).then(blob => {
   if (record.version !== version || !record.visible) return;
   const previousURL = record.url;
   record.url = URL.createObjectURL(blob);
   record.pixels = width;
   record.image.src = record.url;
   if (previousURL) URL.revokeObjectURL(previousURL);
  }).catch(error => {
   if (record.version === version && record.index === selected) status(error.message);
  }).finally(() => {
   record.rendering = false;
   rendering--;
   drainRenders();
  });
 }
}

function scrollToPage(index) {
 const record = orderedPapers[index];
 if (!record) return;
 const top = record.element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
 viewport.scrollTop += top - parseFloat(getComputedStyle(viewport).paddingTop);
 ignoreTop = viewport.scrollTop;
}

function pageAtY(y) {
 let low = 0, high = orderedPapers.length - 1;
 while (low < high) {
  const middle = (low + high) >> 1;
  if (orderedPapers[middle].element.getBoundingClientRect().bottom < y) low = middle + 1;
  else high = middle;
 }
 return orderedPapers[low];
}

viewport.addEventListener('scroll', () => {
 if (scrollFrame) return;
 scrollFrame = requestAnimationFrame(() => {
  scrollFrame = 0;
  if (ignoreTop === viewport.scrollTop) return;
  ignoreTop = null;
  const rect = viewport.getBoundingClientRect();
  const currentPaper = pageAtY(rect.top + rect.height * .5);
  if (!gesture && currentPaper && currentPaper.index !== selected) {
   select(currentPaper.index, {jump:false, retain:marked.size > 1});
  }
  for (const record of papers.values()) {
   if (!record.visible && record.url && Math.abs(record.index - selected) > 12) releaseImage(record);
  }
 });
}, {passive:true});

function setZoom(value, x, y, nextFit = fitMode) {
 const rect = viewport.getBoundingClientRect();
 const mouseAnchor = x !== undefined && y !== undefined;
 x ??= rect.left + rect.width / 2;
 y ??= rect.top + rect.height / 2;
 const record = mouseAnchor ? pageAtY(y) : orderedPapers[selected];
 const before = record?.element.getBoundingClientRect();
 const v = before ? Math.max(0, Math.min(1, (y - before.top) / before.height)) : 0;
 const h = before ? (x - before.left) / before.width : .5;
 const anchorY = before && !mouseAnchor ? before.top + v * before.height : y;
 const anchorX = before && !mouseAnchor ? before.left + h * before.width : x;
 const next = Math.max(25, Math.min(400, Math.round(value)));
 if (next === zoom && nextFit === fitMode) return;
 zoom = next;
 fitMode = nextFit;
 $('fit').textContent = zoom + '%';
 $('fitWidth').setAttribute('aria-pressed', fitMode === 'width');
 document.querySelector('[data-invoke="fitWidth"]')?.setAttribute('aria-pressed', fitMode === 'width');
 layout();
 if (record) {
  const after = record.element.getBoundingClientRect();
  viewport.scrollTop += after.top + v * after.height - anchorY;
  viewport.scrollLeft += after.left + h * after.width - anchorX;
  ignoreTop = viewport.scrollTop;
 }
 clearTimeout(zoomTimer);
 zoomTimer = setTimeout(() => {
  for (const record of orderedPapers) if (record.visible) pendingRenders.add(record);
  drainRenders();
 }, 150);
}

viewport.addEventListener('wheel', event => {
 if (!(event.ctrlKey || event.metaKey) || !orderedPapers.length || event.deltaY === 0) return;
 event.preventDefault();
 if (gesture) return;
 const distance = Math.min(200, Math.abs(event.deltaY) * (event.deltaMode ? 24 : 1));
 setZoom(zoom + Math.sign(-event.deltaY) * Math.max(1, Math.round(zoom * distance / 1000)), event.clientX, event.clientY);
}, {passive:false});
$('fit').onclick = () => setZoom(100, undefined, undefined, 'page');
$('fitWidth').onclick = () => setZoom(100, undefined, undefined, fitMode === 'width' ? 'page' : 'width');
$('smaller').onclick = () => setZoom(zoom - 25);
$('larger').onclick = () => setZoom(zoom + 25);

$('pager').onclick = () => run(async () => {
 const answer = await promptFields('페이지로 이동', [
  {name:'page', label:'페이지 번호 (1–' + data.pages.length + ')', type:'number', value:String(selected + 1), required:true},
 ], '이동');
 if (!answer) return;
 const index = Number(answer.page) - 1;
 if (!Number.isInteger(index) || index < 0 || index >= data.pages.length) throw new Error('문서 범위 안의 페이지 번호를 입력해 주세요.');
 select(index);
});

function coordinates(event, overlay) {
 const rect = overlay.getBoundingClientRect();
 return [Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
  Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))];
}
stack.addEventListener('pointerdown', event => {
 const element = event.target.closest('.paper');
 if (event.button !== 0 || !element) return;
 const record = papers.get(Number(element.dataset.pageId));
 select(record.index, {jump:false});
 viewport.focus({preventScroll:true});
 if (!mode || !record.url || event.target !== record.overlay) return;
 const overlay = record.overlay;
 const at = coordinates(event, overlay), kind = mode, index = record.index;
 if (kind === 'text' || kind === 'note') {
  run(async () => {
   const answer = await promptFields(kind === 'text' ? '텍스트 추가' : '메모 추가',
    [{name:'text', label:kind === 'text' ? '텍스트' : '메모', required:true}]);
   if (answer && data.pages[index]?.id === record.page.id) await addEdit({kind, start:at, text:answer.text}, index);
  });
  return;
 }
 overlay.setPointerCapture(event.pointerId);
 overlay.width = overlay.clientWidth;
 overlay.height = overlay.clientHeight;
 gesture = {kind, index, overlay, pageId:record.page.id, pointer:event.pointerId, points:[at]};
});
stack.addEventListener('pointermove', event => {
 if (gesture?.pointer !== event.pointerId) return;
 const {overlay, kind, points} = gesture;
 const at = coordinates(event, overlay);
 points.push(at);
 const context = overlay.getContext('2d');
 const xy = ([x,y]) => [x * overlay.width, y * overlay.height];
 context.clearRect(0, 0, overlay.width, overlay.height);
 if (kind === 'ink') {
  context.beginPath();
  context.moveTo(...xy(points[0]));
  points.slice(1).forEach(point => context.lineTo(...xy(point)));
  context.strokeStyle = '#244e76';
  context.lineWidth = 2;
  context.stroke();
 } else {
  const [x,y] = xy(points[0]);
  const [x2,y2] = xy(at);
  context.fillStyle = kind === 'area-redact' ? '#14182999' : kind === 'highlight' ? '#ffe45788' : '#244e7655';
  context.fillRect(x,y,x2-x,y2-y);
 }
});
function cancelGesture() {
 if (!gesture) return;
 const {overlay} = gesture;
 gesture = null;
 overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height);
}
stack.addEventListener('pointercancel', cancelGesture);
stack.addEventListener('lostpointercapture', cancelGesture);
stack.addEventListener('pointerup', event => {
 if (gesture?.pointer !== event.pointerId) return;
 const {kind, points, index, pageId, overlay} = gesture;
 const end = coordinates(event, overlay);
 cancelGesture();
 if (data.pages[index]?.id !== pageId || (Math.hypot(points[0][0]-end[0], points[0][1]-end[1]) < .003 && points.length < 4)) return;
 run(() => addEdit(kind === 'ink' ? {kind, points:[...points,end]} : {kind, start:points[0], end, image:kind === 'stamp' ? activeStamp : undefined}, index));
});

function showPageMenu(x, y) {
 const menu = $('pageMenu');
 menu.hidden = false;
 for (const button of menu.querySelectorAll('button')) button.disabled = $(button.dataset.action).disabled;
 menu.style.left = Math.min(x, innerWidth - menu.offsetWidth - 5) + 'px';
 menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 5) + 'px';
 menu.querySelector('button:not(:disabled)')?.focus();
}
$('pageMenu').addEventListener('click', event => {
 const button = event.target.closest('[data-action]');
 if (!button) return;
 $('pageMenu').hidden = true;
 $('pages').children[selected]?.focus({preventScroll:true});
 $(button.dataset.action).click();
});
document.addEventListener('pointerdown', event => {
 if (!$('pageMenu').contains(event.target)) $('pageMenu').hidden = true;
});
document.addEventListener('keydown', event => {
 if ($('dialog').open || event.isComposing || event.target.closest?.('input, textarea, select, [contenteditable=true]')) return;
 const key = event.key.toLowerCase();
 const mod = event.ctrlKey || event.metaKey;
 const inList = !!event.target.closest?.('.thumb');
 const inViewer = viewport.contains(event.target);
 const handled = action => { event.preventDefault(); action(); };
 if (key === 'escape') {
  if (!$('pageMenu').hidden) {
   $('pageMenu').hidden = true;
   $('pages').children[selected]?.focus({preventScroll:true});
  }
  cancelGesture();
  if (mode) setMode('');
  return;
 }
 if (mod && !event.altKey) {
  const buttons = {o:'open', s:'save', f:'search', z:event.shiftKey ? 'redo' : 'undo', y:'redo', d:'copy', p:'print', g:'pager', '0':'fit'};
  if (key === 'n' && !$('newWindow').hidden) return handled(() => $('newWindow').click());
  if (buttons[key]) return handled(() => $(buttons[key]).click());
  if (['+', '=', '-', '_'].includes(key)) return handled(() => $(key === '+' || key === '=' ? 'larger' : 'smaller').click());
  if (key === 'a' && inList) return handled(() => {
   marked = new Set(data.pages.map(page => page.id));
   syncSelection();
  });
 }
 if (!data.pages.length) return;
 if ((key === 'delete' || key === 'backspace') && inList) return handled(() => $('remove').click());
 if (event.altKey && inList && (key === 'arrowup' || key === 'arrowdown')) {
  return handled(() => $(key === 'arrowup' ? 'up' : 'down').click());
 }
 if (mod && (inList || inViewer) && (key === 'home' || key === 'end')) {
  return handled(() => select(key === 'home' ? 0 : data.pages.length - 1, {focus:inList}));
 }
 if (!inList || mod || event.altKey) return;
 if (key === 'contextmenu' || (key === 'f10' && event.shiftKey)) {
  const rect = event.target.getBoundingClientRect();
  return handled(() => showPageMenu(rect.left, rect.bottom));
 }
 const destination = {arrowup:selected-1, arrowleft:selected-1, arrowdown:selected+1, arrowright:selected+1,
  home:0, end:data.pages.length - 1, pageup:selected-1, pagedown:selected+1}[key];
 if (destination !== undefined) handled(() => select(destination, {extend:event.shiftKey, focus:true}));
});
$('shortcuts').onclick = () => run(() => promptFields('키보드 단축키', [], '닫기', [
 'Ctrl+N 새 창 · Ctrl+O 열기 · Ctrl+S PDF 저장 · Ctrl+P 인쇄',
 'Ctrl+F 검색 · Ctrl+G 페이지 이동',
 'Ctrl+Z 실행 취소 · Ctrl+Y 다시 실행 · Ctrl+D 복제',
 'Ctrl+휠 또는 Ctrl++/− 확대·축소 · Ctrl+0 한 페이지 맞춤',
 '페이지 목록에서 Delete 삭제 · Ctrl+A 전체 선택',
 'Shift+클릭 범위 선택 · Ctrl+클릭 개별 선택 · 우클릭 메뉴',
 '방향키 페이지 이동 · Alt+↑/↓ 순서 변경 · Esc 도구 종료',
].join('\n')));

let printing = false;
function clearPrint() {
 const container = $('printPages');
 for (const image of container.querySelectorAll('img')) URL.revokeObjectURL(image.src);
 container.replaceChildren();
 printing = false;
}
window.addEventListener('afterprint', clearPrint);
$('print').onclick = () => run(async () => {
 if (printing || !data.pages.length) return;
 printing = true;
 const pages = data.pages;
 const container = $('printPages');
 status('인쇄할 ' + pages.length + '페이지를 준비 중…');
 try {
  for (const page of pages) {
   const blob = await api('render', {pages:[page], width:1700});
   const paper = document.createElement('div');
   const image = document.createElement('img');
   image.src = URL.createObjectURL(blob);
   paper.append(image);
   container.append(paper);
   await image.decode();
  }
  status('인쇄 대화상자를 열었습니다.');
  window.print();
 } catch (error) {
  clearPrint();
  throw error;
 }
});
