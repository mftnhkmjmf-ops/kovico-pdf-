"use strict";
const $ = id => document.getElementById(id);
const paths = {
 file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 13h6 M9 17h5',
 folder:'M3 6h7l2 2h9v11H3z', download:'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
 upload:'M12 16V4M8 8l4-4 4 4M4 16v4h16v-4', undo:'m9 6-5 5 5 5 M4 11h10a5 5 0 0 1 5 5v2',
 redo:'m15 6 5 5-5 5 M20 11H10a5 5 0 0 0-5 5v2',
 grid:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
 merge:'M4 5h6v8H4z M14 5h6v8h-6z M7 14v5h10v-5 M12 19v3',
 split:'M12 20v-8m0 0-6-6m6 6 6-6M3 10V3h7m4 0h7v7',
 text:'M4 5h16v3 M4 5v3 M12 5v14 M8 19h8',
 highlight:'m4 16 9-11 5 4-9 10H4z M11 8l5 4 M3 22h12',
 note:'M4 4h16v11l-5 5H4z M15 20v-5h5 M8 9h8 M8 13h5',
 pen:'m4 20 2-6L17 3l4 4-11 11-6 2z M14 6l4 4',
 search:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm0 5 5 5',
 plus:'M12 5v14M5 12h14', minus:'M5 12h14', left:'m15 5-7 7 7 7', right:'m9 5 7 7-7 7',
 grip:'M9 5h.1 M15 5h.1 M9 12h.1 M15 12h.1 M9 19h.1 M15 19h.1',
 sliders:'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M15 10v4 M10 16v4',
 rotate:'M4 10a8 8 0 1 1 1 7 M4 4v6h6', copy:'M8 8h12v12H8z M16 8V4H4v12h4',
 up:'m6 11 6-6 6 6m-6-6v14', down:'m6 13 6 6 6-6m-6 6V5',
 trash:'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5',
 redact:'M4 5h16v14H4z M7 12h10', stamp:'M4 16h16v4H4z M8 15v-3c0-2 2-2 2-4a3 3 0 0 1 4 0c0 2 2 2 2 4v3',
 image:'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M14 8h.1',
 shield:'M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6z M8 12l3 3 5-5',
 print:'M7 8V3h10v5 M7 17H4V8h16v9h-3 M7 14h10v7H7z M16 11h1',
 width:'M3 5v14 M21 5v14 M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3',
 'new-window':'M4 5h16v14H4z M4 9h16 M12 11v6 M9 14h6',
 sidebar:'M4 5h16v14H4z M9 5v14 M6.5 9h.1 M6.5 12h.1 M6.5 15h.1',
 help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.5 9a2.5 2.5 0 1 1 4 2.1c-1 .7-1.5 1.1-1.5 2.4 M12 17h.1',
 'fit-page':'M8 4H4v4 M16 4h4v4 M4 16v4h4 M16 20h4v-4 M8 7h8v10H8z',
 go:'M4 6h10 M4 12h5 M4 18h10 M13 12h7m-3-3 3 3-3 3',
 crop:'M6 3v15h15 M3 6h15v15 M9 15l6-6',
 ocr:'M8 4H4v4 M16 4h4v4 M4 16v4h4 M16 20h4v-4 M9 15l3-7 3 7 M10 13h4',
 close:'m6 6 12 12m0-12L6 18',
};
function icon(name) {
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
const token = document.querySelector('[name=kovico-token]').content;
let data = {pages: [], title: ''};
let selected = 0, mode = '', mergeInput = false, dragged = null;
let pageId = 0, marked = new Set(), selectionAnchor;
let undo = [], redo = [], dialogResult, dialogValues;
const thumbnails = new Map();
let activeStamp;
const hints = {'area-redact':'영구히 가릴 영역을 드래그하세요.', crop:'남길 영역을 드래그하세요.', stamp:'이미지 크기와 위치를 드래그해 정하세요.', text:'페이지에서 텍스트를 넣을 위치를 클릭하세요.', note:'메모를 넣을 위치를 클릭하세요.', highlight:'강조할 영역을 드래그하세요.', ink:'페이지에 서명을 그리세요.'};
const status = msg => { $('status').textContent = msg; };
const current = () => data.pages[selected];
const desktop = () => window.pywebview?.api;
const row = (source = null, index = 0, name = '빈 페이지', size = [595,842]) =>
 ({id:++pageId, source, index, name, size, rotation:0, edits:[]});
const selection = () => marked.size ? marked : new Set([current()?.id]);
const snapshot = () => ({data, selected, marked:new Set(marked), selectionAnchor});
async function api(name, body = {}, password = '', extraHeaders = {}) {
 const isFile = body instanceof Blob;
 const headers = {'X-Kovico-Token':token, 'Content-Type':isFile ? 'application/octet-stream' : 'application/json', ...extraHeaders};
 if (password) headers['X-PDF-Password'] = encodeURIComponent(password);
 const response = await fetch('/api/' + name, {method:'POST', headers, body:isFile ? body : JSON.stringify(body)});
 if (!response.ok) {
  const error = await response.json().catch(() => ({}));
  throw new Error(error.error || '작업을 처리할 수 없습니다.');
 }
 return response.headers.get('Content-Type').includes('json') ? response.json() : response.blob();
}
function run(task) {
 Promise.resolve().then(task).catch(error => status(error.message));
}
function commit(change, msg) {
 const before = snapshot();
 const focusList = document.activeElement?.classList.contains('thumb');
 data = structuredClone(data);
 change();
 undo.push(before);
 if (undo.length > 60) undo.shift();
 redo = [];
 selected = Math.max(0, Math.min(selected, data.pages.length - 1));
 reconcileSelection(before.data.pages[before.selected]?.id);
 refresh({jump:before.selected !== selected || before.data.pages[before.selected]?.id !== current()?.id, focusList});
 status(msg);
 window.scheduleRecovery?.();
}
function restore(from, to, msg) {
 if (!from.length) return;
 const focusList = document.activeElement?.classList.contains('thumb');
 to.push(snapshot());
 ({data, selected, marked, selectionAnchor} = from.pop());
 refresh({jump:true, focusList});
 status(msg);
 window.scheduleRecovery?.();
}
function reconcileSelection(previousId) {
 const ids = new Set(data.pages.map(page => page.id));
 marked = new Set([...marked].filter(id => ids.has(id)));
 if (previousId !== current()?.id && !marked.has(current()?.id)) {
  marked = new Set(current() ? [current().id] : []);
  selectionAnchor = current()?.id;
 }
}
function promptFields(title, specs, submit = '확인', description = '') {
 if ($('dialog').open) return Promise.resolve(null);
 $('dialogTitle').textContent = title;
 $('confirm').textContent = submit;
 const root = $('fields');
 root.replaceChildren();
 if (description) {
  const p = document.createElement('p');
  p.textContent = description;
  p.className = 'dialog-description';
  root.append(p);
 }
 for (const spec of specs) {
  const label = document.createElement('label');
  label.textContent = spec.label;
  const input = document.createElement(spec.options ? 'select' : 'input');
  input.name = spec.name;
  if (spec.options) {
   for (const [value, text] of spec.options) input.add(new Option(text, value));
  } else {
   input.type = spec.type || 'text';
   if (input.type === 'number') input.step = 'any';
   input.placeholder = spec.placeholder || '';
   input.required = spec.required || false;
   input.maxLength = spec.maxLength || 300;
  }
  input.value = spec.value ?? input.value;
  label.append(input);
  root.append(label);
 }
 dialogValues = null;
 $('dialog').showModal();
 return new Promise(resolve => { dialogResult = resolve; });
}
$('dialog').addEventListener('close', () => {
 const resolve = dialogResult;
 dialogResult = null;
 resolve?.(dialogValues);
});
$('dialogForm').onsubmit = event => {
 event.preventDefault();
 dialogValues = Object.fromEntries(new FormData(event.currentTarget));
 $('dialog').close();
};
$('cancel').onclick = $('closeDialog').onclick = () => $('dialog').close();
function getThumb(page) {
 const key = JSON.stringify([page.source, page.index, page.rotation, page.edits]);
 if (!thumbnails.has(key)) {
  if (thumbnails.size >= 400) {
   const [oldest, value] = thumbnails.entries().next().value;
   thumbnails.delete(oldest);
   value.then(URL.revokeObjectURL).catch(() => {});
  }
  thumbnails.set(key, api('render', {pages:[page], width:100}).then(URL.createObjectURL).catch(error => {
   thumbnails.delete(key);
   throw error;
  }));
 }
 return thumbnails.get(key);
}
const observer = new IntersectionObserver(entries => {
 for (const entry of entries) {
  if (!entry.isIntersecting) continue;
  observer.unobserve(entry.target);
  const {target} = entry;
  getThumb(target.pageRow).then(url => { target.src = url; }).catch(() => {});
 }
}, {root:$('pages'), rootMargin:'160px'});
function renderList() {
 const panel = $('pages');
 const scroll = panel.scrollTop;
 observer.disconnect();
 panel.replaceChildren();
 if (!data.pages.length) {
  const empty = document.createElement('div');
  empty.className = 'page-empty';
  empty.innerHTML = icon('file') + '<span>아직 페이지가 없어요</span>';
  panel.append(empty);
 }
 data.pages.forEach((page, index) => {
  const button = document.createElement('button');
  button.className = 'thumb';
  button.dataset.index = index;
  button.setAttribute('aria-label', (index + 1) + '페이지');
  button.title = (index + 1) + '페이지 · ' + page.name;
  button.draggable = true;
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.pageRow = page;
  const number = document.createElement('strong');
  number.textContent = String(index + 1).padStart(2, '0');
  const source = document.createElement('span');
  source.className = 'source';
  source.textContent = page.name;
  source.title = page.name;
  button.append(img, number, source);
  panel.append(button);
  observer.observe(img);
  button.onclick = event => select(index, {
   extend:event.shiftKey, toggle:event.ctrlKey || event.metaKey,
  });
  button.oncontextmenu = event => {
   event.preventDefault();
   if (!marked.has(page.id)) select(index);
   showPageMenu(event.clientX, event.clientY);
  };
  button.ondragstart = event => {
   dragged = index;
   event.dataTransfer.effectAllowed = 'move';
   event.dataTransfer.setData('text/plain', String(index));
  };
  button.ondragend = () => { dragged = null; button.classList.remove('target'); };
  button.ondragover = event => {
   if (dragged === null) return;
   event.preventDefault();
   button.classList.toggle('target', dragged !== index);
  };
  button.ondragleave = () => button.classList.remove('target');
  button.ondrop = event => {
   if (dragged === null) return;
   event.preventDefault();
   const from = dragged;
   dragged = null;
   move(from, index);
  };
 });
 panel.scrollTop = scroll;
}
function syncSelection(reveal = true) {
 const panel = $('pages');
 const count = data.pages.length;
 const ids = selection();
 for (const button of panel.querySelectorAll('.thumb')) {
  const index = Number(button.dataset.index);
  button.classList.toggle('active', ids.has(data.pages[index].id));
  button.classList.toggle('current', index === selected && ids.size > 1);
  button.tabIndex = index === selected ? 0 : -1;
  button.setAttribute('aria-pressed', ids.has(data.pages[index].id));
  button.setAttribute('aria-current', index === selected ? 'page' : 'false');
 }
 const thumb = panel.children[selected];
 if (reveal && count && thumb) {
  const outer = panel.getBoundingClientRect();
  const rect = thumb.getBoundingClientRect();
  if (rect.top < outer.top) panel.scrollTop += rect.top - outer.top;
  if (rect.bottom > outer.bottom) panel.scrollTop += rect.bottom - outer.bottom;
 }
 $('position').textContent = count ? '문서 미리보기 · ' + (selected + 1) + '페이지' : '문서 미리보기';
 $('pager').textContent = (count ? selected + 1 : 0) + ' / ' + count;
 $('prev').disabled = !count || !selected;
 $('next').disabled = !count || selected === count - 1;
 $('up').disabled = !count || ids.has(data.pages[0].id);
 $('down').disabled = !count || ids.has(data.pages[count - 1].id);
}
function select(index, {jump = true, extend = false, toggle = false, retain = false, focus = false} = {}) {
 if (index < 0 || index >= data.pages.length) return;
 const id = data.pages[index].id;
 if (extend) {
  const anchor = data.pages.findIndex(page => page.id === selectionAnchor);
  const from = anchor < 0 ? selected : anchor;
  const [start, end] = [from, index].sort((a,b) => a - b);
  marked = new Set(data.pages.slice(start, end + 1).map(page => page.id));
 } else if (toggle) {
  marked = new Set(selection());
  if (marked.has(id) && marked.size > 1) {
   marked.delete(id);
   index = data.pages.findIndex(page => marked.has(page.id));
  } else marked.add(id);
  selectionAnchor = data.pages[index].id;
 } else if (!retain) {
  marked = new Set([id]);
  selectionAnchor = id;
 }
 selected = index;
 syncSelection();
 if (focus) $('pages').children[selected]?.focus({preventScroll:true});
 if (jump) scrollToPage(selected);
}
function move(from, to) {
 if (from === to || to < 0 || to >= data.pages.length) return;
 const id = data.pages[from].id;
 const group = marked.has(id) ? new Set(marked) : new Set([id]);
 const targetId = data.pages[to].id;
 if (group.has(targetId)) return;
 commit(() => {
  const moving = data.pages.filter(page => group.has(page.id));
  const rest = data.pages.filter(page => !group.has(page.id));
  const place = rest.findIndex(page => page.id === targetId) + Number(from < to);
  rest.splice(place, 0, ...moving);
  data.pages = rest;
  marked = group;
  selected = rest.findIndex(page => page.id === id);
 }, '페이지 순서를 변경했습니다.');
}
function setMode(next) {
 mode = next;
 document.querySelectorAll('[data-mode]').forEach(button => {
  const active = button.dataset.mode === mode;
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', active);
 });
 $('arrange').classList.toggle('chosen', !mode);
 $('hint').textContent = hints[mode] || '';
 $('paperStack').classList.toggle('editing', !!mode);
}
function refresh({jump = false, focusList = false} = {}) {
 const count = data.pages.length;
 const title = count ? data.title : '';
 $('filename').textContent = title || '새 문서';
 if (desktop()?.set_document_title) run(() => desktop().set_document_title(title));
 $('count').textContent = count + '페이지';
 document.querySelectorAll('.requires').forEach(button => { button.disabled = !count; });
 $('undo').disabled = !undo.length;
 $('redo').disabled = !redo.length;
 $('split').disabled = count < 2;
 $('welcome').hidden = !!count;
 $('paperStack').hidden = !count;
 if (!count) setMode('');
 renderList();
 syncSelection();
 renderContinuous();
 if (jump) scrollToPage(selected);
 if (focusList) ($('pages').children[selected]?.matches('.thumb') ? $('pages').children[selected] : $('view')).focus({preventScroll:true});
}
function getRows(result, name) {
 const rows = Array.from({length:result.count}, (_, index) => row(result.source, index, name, result.sizes?.[index]));
 for (const [title, index] of result.toc || []) (rows[index].bookmarks ??= []).push(title);
 return rows;
}
function upload(file) {
 return loadWithPassword(file.name, password => api('upload', file, password));
}
async function loadWithPassword(name, load) {
 let password = '';
 while (true) {
  try {
   return await load(password);
  } catch (error) {
   if (!error.message.includes('PDF 암호')) throw error;
   const answer = await promptFields('PDF 암호', [{name:'password', label:name, type:'password', required:true}]);
   if (!answer) return null;
   password = answer.password;
  }
 }
}
async function openFiles(files, merge) {
 if (!files.length) return;
 if (!merge && data.pages.length) {
  const answer = await promptFields('새 문서 열기', [], '열기', '현재 문서는 실행 취소로 돌아갈 수 있습니다.');
  if (!answer) return;
 }
 const incoming = [];
 let title;
 for (const file of files) {
  status(file.name + ' 여는 중…');
  const result = await upload(file);
  if (!result) continue;
  title ??= file.name;
  incoming.push(...getRows(result, file.name));
 }
 if (!incoming.length) return;
 commit(() => {
  if (merge && data.pages.length) {
   selected = data.pages.length;
   data.pages.push(...incoming);
  } else {
   data = {pages:incoming, title:files.length > 1 ? '병합 문서.pdf' : title};
   selected = 0;
  }
 }, incoming.length + '페이지를 불러왔습니다.');
}
async function openDesktopPDF() {
 const {name} = await api('desktop-pdf', {info:true});
 if (!name) return;
 status(name + ' 여는 중…');
 const result = await loadWithPassword(name, password => api('desktop-pdf', {}, password));
 if (!result?.count) return;
 commit(() => {
  data = {pages:getRows(result, name), title:name};
  selected = 0;
 }, result.count + '페이지를 불러왔습니다.');
}
function choose(merge) {
 if (!merge && desktop()?.choose_documents) {
  run(async () => {
   if (await desktop().choose_documents(!data.pages.length)) await openDesktopPDF();
  });
  return;
 }
 mergeInput = merge;
 $('input').click();
}
$('open').onclick = $('welcomeOpen').onclick = () => choose(false);
$('newWindow').onclick = () => run(() => desktop().new_window());
function enableDesktop() {
 $('newWindow').hidden = false;
 run(openDesktopPDF);
}
$('merge').onclick = () => choose(true);
$('input').onchange = event => {
 const files = [...event.target.files];
 const merge = mergeInput;
 event.target.value = '';
 run(() => openFiles(files, merge));
};
document.addEventListener('dragover', event => {
 if (!event.dataTransfer.types.includes('Files')) return;
 event.preventDefault();
 $('view').classList.add('dragging');
});
document.addEventListener('dragleave', event => {
 if (!event.relatedTarget) $('view').classList.remove('dragging');
});
document.addEventListener('drop', event => {
 if (!event.dataTransfer.files.length) return;
 event.preventDefault();
 $('view').classList.remove('dragging');
 run(() => openFiles([...event.dataTransfer.files], !!data.pages.length));
});
$('sample').onclick = () => run(async () => {
 const result = await api('sample');
 commit(() => {
  data = {pages:getRows(result, '샘플'), title:'kovico pdf 샘플.pdf'};
  selected = 0;
 }, '샘플 문서를 열었습니다.');
});
$('blank').onclick = () => commit(() => {
 if (!data.pages.length) data.title = '새 문서.pdf';
 else selected++;
 data.pages.splice(selected, 0, row());
}, '빈 페이지를 추가했습니다.');
$('rotate').onclick = () => {
 const ids = selection();
 commit(() => data.pages.forEach(page => {
  if (ids.has(page.id)) page.rotation = (page.rotation + 90) % 360;
 }), ids.size + '페이지를 90° 회전했습니다.');
};
$('copy').onclick = () => {
 const ids = selection();
 commit(() => {
  const last = data.pages.findLastIndex(page => ids.has(page.id));
  const copies = data.pages.filter(page => ids.has(page.id)).map(page => ({...structuredClone(page), id:++pageId}));
  data.pages.splice(last + 1, 0, ...copies);
  selected = last + 1;
  marked = new Set(copies.map(page => page.id));
  selectionAnchor = copies[0].id;
 }, ids.size + '페이지를 복제했습니다.');
};
$('remove').onclick = () => {
 const ids = selection();
 commit(() => {
  selected = data.pages.findIndex(page => ids.has(page.id));
  data.pages = data.pages.filter(page => !ids.has(page.id));
  marked = new Set();
 }, ids.size + '페이지를 삭제했습니다.');
};
function moveSelection(step) {
 const ids = selection();
 const matches = page => ids.has(page.id);
 const edge = step < 0 ? data.pages.findIndex(matches) : data.pages.findLastIndex(matches);
 move(ids.has(current()?.id) ? selected : edge, edge + step);
}
$('up').onclick = () => moveSelection(-1);
$('down').onclick = () => moveSelection(1);
$('next').onclick = () => select(selected + 1);
$('prev').onclick = () => select(selected - 1);
$('undo').onclick = () => restore(undo, redo, '실행을 취소했습니다.');
$('redo').onclick = () => restore(redo, undo, '변경을 다시 실행했습니다.');
$('arrange').onclick = () => setMode('');
document.querySelectorAll('[data-mode]').forEach(button => {
 button.onclick = () => setMode(mode === button.dataset.mode ? '' : button.dataset.mode);
});
async function addEdit(op, index = selected) {
 const original = data.pages[index];
 const edited = structuredClone(original);
 op.rotation = edited.rotation;
 edited.edits.push(op);
 await api('render', {pages:[edited], width:100});
 if (data.pages[index] !== original) throw new Error('페이지를 다시 선택하고 편집해 주세요.');
 commit(() => { data.pages[index] = edited; }, '페이지에 편집을 적용했습니다.');
}
function textEdit(kind, title) {
 return () => run(async () => {
  const index = selected;
  const specs = [{name:'query', label:'찾을 문구', required:true}];
  if (kind === 'replace') specs.push({name:'text', label:'바꿀 문구', required:true});
  const answer = await promptFields(title, specs, '적용', '현재 페이지에서 검색되는 모든 일치 항목에 적용됩니다.');
  if (answer) await addEdit({kind, ...answer}, index);
 });
}
$('replace').onclick = textEdit('replace', '텍스트 바꾸기');
$('redact').onclick = textEdit('redact', '텍스트 가리기');
$('watermark').onclick = () => run(async () => {
 const answer = await promptFields('워터마크 추가', [{name:'text', label:'워터마크 문구', required:true, maxLength:42}], '전체 페이지에 적용');
 if (!answer) return;
 commit(() => data.pages.forEach(page => page.edits.push({kind:'watermark', start:[.13,.52], size:34, text:answer.text, rotation:page.rotation})), '워터마크를 추가했습니다.');
});
$('search').onclick = () => run(async () => {
 const answer = await promptFields('문서 검색', [{name:'query', label:'검색어', required:true}], '검색');
 if (!answer) return;
 const results = await api('search', {pages:data.pages, query:answer.query});
 if (!results.length) return status('검색 결과가 없습니다.');
 const match = await promptFields('검색 결과', [{name:'index', label:'일치하는 페이지', options:results.map(index => [index, (index + 1) + '페이지'])}], '이동');
 if (match) select(Number(match.index));
});
function saveBlob(blob, name) {
 const link = document.createElement('a');
 const url = URL.createObjectURL(blob);
 link.href = url;
 link.download = name;
 link.click();
 setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const baseName = () => (data.title || 'kovico pdf').replace(/\.pdf$/i, '');
async function exportFile(pages, name, options) {
 status('파일을 만드는 중…');
 saveBlob(await api('export', {pages, ...options}), name);
 status(name + ' 파일을 내보냈습니다.');
}
$('save').onclick = () => run(async () => {
 const answer = await promptFields('PDF 내보내기', [
  {name:'name', label:'파일 이름', value:baseName() + '.pdf', required:true},
  {name:'password', label:'열기 암호 (선택)', type:'password', maxLength:32},
  {name:'dpi', label:'이미지 압축', options:[['0','원본 해상도 유지'],['220','고화질 · 220 DPI'],['150','표준 · 150 DPI'],['96','작은 용량 · 96 DPI']]}
 ], 'PDF 저장');
 if (answer) await exportFile(data.pages, /\.pdf$/i.test(answer.name) ? answer.name : answer.name + '.pdf', {password:answer.password, dpi:answer.dpi});
});
$('images').onclick = () => run(() => exportFile(data.pages, baseName() + '-PNG.zip', {format:'png'}));
function parsePages(text) {
 const indices = [];
 for (const part of text.split(',')) {
  const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
  if (!match) throw new Error('페이지 범위는 1, 3-5 형식으로 입력해 주세요.');
  const first = Number(match[1]), last = Number(match[2] || match[1]);
  if (first < 1 || last > data.pages.length || first > last) throw new Error('문서 범위 안의 페이지 번호를 입력해 주세요.');
  for (let i = first; i <= last; i++) indices.push(i - 1);
 }
 return indices;
}
$('extract').onclick = () => run(async () => {
 const answer = await promptFields('페이지 추출', [{name:'range', label:'페이지 번호 또는 범위', value:String(selected + 1), required:true}], '추출');
 if (answer) await exportFile(parsePages(answer.range).map(index => data.pages[index]), baseName() + '-추출.pdf');
});
$('split').onclick = () => run(async () => {
 const answer = await promptFields('PDF 분할', [{name:'range', label:'이 페이지 뒤에서 분할', value:String(Math.min(selected + 1, data.pages.length - 1)), required:true}], 'PDF 2개 저장');
 if (!answer) return;
 const point = Number(answer.range);
 if (!Number.isInteger(point) || point < 1 || point >= data.pages.length) throw new Error('마지막 페이지보다 작은 번호를 입력해 주세요.');
 const output = await api('export', {pages:data.pages.slice(0, point), split:data.pages.slice(point)});
 saveBlob(output, baseName() + '-분할.zip');
 status('분할한 PDF 2개를 ZIP으로 저장했습니다.');
});
window.addEventListener('DOMContentLoaded', () => {
 refresh();
 if (desktop()?.new_window) enableDesktop();
 else window.addEventListener('pywebviewready', enableDesktop, {once:true});
});
