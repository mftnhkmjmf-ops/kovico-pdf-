"use strict";

function pickFiles(accept, multiple = false, directory = false) {
 return new Promise(resolve => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple;
 if (directory) input.setAttribute('webkitdirectory', '');
  input.hidden = true;
  const finish = files => { input.remove(); resolve(files); };
  input.addEventListener('change', () => finish([...input.files]), {once:true});
  input.addEventListener('cancel', () => finish([]), {once:true});
  document.body.append(input);
  input.click();
 });
}

$('areaRedact').onclick = () => run(async () => {
 if (mode === 'area-redact') return setMode('');
 const ready = await promptFields('영역 가리기', [], '영역 선택',
  '가릴 부분을 드래그하세요. PDF를 내보내면 선택 영역의 문구와 이미지 픽셀이 제거됩니다. 겹치는 선·도형·주석은 함께 제거될 수 있습니다.');
 if (ready) setMode('area-redact');
});
$('insertImage').onclick = async () => {
 const [file] = await pickFiles('.png,.jpg,.jpeg,image/png,image/jpeg');
 if (!file) return;
 run(async () => {
  const {image} = await api('stamp', file);
  activeStamp = image;
  setMode('stamp');
 });
};

async function runOCR() {
 const answer = await promptFields('한글 · 영문 OCR', [
  {name:'language', label:'인식 언어', options:[['kor+eng','한글과 영어'],['kor','한글'],['eng','영어']]},
 ], 'OCR 시작', '텍스트가 없는 페이지에 검색 가능한 문자 레이어를 추가합니다. 이미 글자를 선택할 수 있는 페이지는 건너뜁니다.');
 if (!answer) return;
 const snapshot = data;
 status('문자를 인식하는 중…');
 const result = await api('ocr', {pages:snapshot.pages, language:answer.language});
 if (data !== snapshot) throw new Error('인식 중 문서가 변경되었습니다. 다시 시도해 주세요.');
 commit(() => { data.pages = getRows(result, snapshot.title); }, 'OCR을 완료했습니다. 문서에서 글자를 검색할 수 있습니다.');
}
$('runOCR').onclick = () => run(runOCR);

async function importOffice() {
 const [file] = await pickFiles('.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.odt,.ods');
 if (!file) return;
 status('문서를 PDF로 변환하는 중…');
 const ext = file.name.slice(file.name.lastIndexOf('.'));
 const result = await api('office', file, '', {'X-Office-Ext':ext});
 commit(() => {
  data = {pages:getRows(result, file.name), title:file.name.slice(0, -ext.length) + '.pdf'};
  selected = 0;
 }, '문서를 PDF로 변환했습니다.');
}

async function comparePDF() {
 const [file] = await pickFiles('.pdf,application/pdf');
 if (!file) return;
 const other = await upload(file);
 if (!other) return;
 const result = await api('compare', {pages:data.pages, other:getRows(other, file.name)});
 if (!result.length) {
  await promptFields('PDF 비교 결과', [], '닫기', '페이지 순서대로 비교한 결과, 글자와 화면에서 차이가 발견되지 않았습니다.');
  return;
 }
 const summary = result.map(change => {
  const lines = change.diff?.length ? '\n' + change.diff.join('\n') : '';
  return change.page + '페이지 · ' + change.summary + lines;
 }).join('\n\n');
 const choices = result.filter(change => change.page <= data.pages.length);
 const answer = await promptFields('PDF 비교 · ' + result.length + '페이지 변경',
  choices.length ? [{name:'page', label:'현재 문서에서 이동할 페이지', options:choices.map(change => [change.page, change.page + '페이지'])}] : [],
  choices.length ? '이동' : '닫기', summary);
 if (answer?.page) select(Number(answer.page) - 1);
}

async function fillForm() {
 const index = selected;
 const fields = await api('fields', {pages:[current()]});
 if (!fields.length) return status('이 페이지에서 작성할 수 있는 PDF 양식 필드가 없습니다.');
 const answer = await promptFields('PDF 양식 작성', fields.map(field => ({
  name:String(field.index), label:field.name, value:field.value || '',
  options:field.choices.length ? field.choices.map(value => [value, value === 'Off' ? '선택 해제' : value]) : undefined
 })), '입력 적용');
 if (!answer) return;
 const original = data.pages[index];
 const edited = structuredClone(original);
 for (const field of fields) {
  const value = answer[field.index];
  if (value !== (field.value || '')) edited.edits.push({kind:'form', widget:field.index, value, rotation:edited.rotation});
 }
 await api('render', {pages:[edited], width:100});
 if (data.pages[index] !== original) throw new Error('페이지를 다시 선택하고 편집해 주세요.');
 commit(() => { data.pages[index] = edited; }, '양식 입력을 적용했습니다.');
}

async function deskew() {
 const answer = await promptFields('페이지 기울기 보정',
  [{name:'angle', label:'회전 각도 (-15° ~ 15°)', value:'1', type:'number', required:true}],
  '보정', '양수는 반시계 방향입니다.');
 if (answer) await addEdit({kind:'deskew', angle:Number(answer.angle)});
}

async function headerFooter() {
 const answer = await promptFields('머리말 · 페이지 번호', [
  {name:'header', label:'머리말', maxLength:55},
  {name:'numbers', label:'페이지 번호', options:[['yes','아래쪽에 추가'],['no','추가 안 함']]},
 ], '전체 페이지에 적용');
 if (!answer || (!answer.header && answer.numbers === 'no')) return;
 commit(() => data.pages.forEach((page, i) => {
  const put = (text, start) => page.edits.push({kind:'text', text, start, size:11, rotation:page.rotation});
  if (answer.header) put(answer.header, [.07,.065]);
  if (answer.numbers === 'yes') put(String(i + 1), [.49,.955]);
 }), '머리말 및 페이지 번호를 적용했습니다.');
}

async function bookmarks() {
 const index = selected;
 const all = data.pages.flatMap((page, i) => (page.bookmarks || []).map(title => [i, (i + 1) + '페이지 · ' + title]));
 const answer = await promptFields('PDF 책갈피', [
  {name:'action', label:'작업', options:[['edit','현재 페이지 책갈피 편집'], ...(all.length ? [['jump','책갈피로 이동']] : [])]},
  {name:'title', label:'현재 페이지 제목 (여러 개는 | 로 구분)', value:(current().bookmarks || []).join(' | '), maxLength:500},
  ...(all.length ? [{name:'jump', label:'이동할 책갈피', options:all}] : []),
 ], '적용', '제목을 비우고 적용하면 현재 페이지의 책갈피가 삭제됩니다.');
 if (!answer) return;
 if (answer.action === 'jump') return select(Number(answer.jump));
 commit(() => {
  data.pages[index].bookmarks = answer.title.split('|').map(title => title.trim()).filter(Boolean);
 }, '책갈피를 편집했습니다.');
}

async function batch(directory = false) {
 const chosen = await pickFiles('.pdf,application/pdf', true, directory);
 const files = chosen.filter(file => /\.pdf$/i.test(file.name));
 if (chosen.length && !files.length) return status('선택한 폴더에 PDF 파일이 없습니다.');
 if (!files.length) return;
 const answer = await promptFields('PDF 일괄 처리 · ' + files.length + '개 파일', [
  {name:'watermark', label:'워터마크 문구 (선택)', maxLength:42},
  {name:'password', label:'공통 열기 암호 (선택)', type:'password', maxLength:32},
  {name:'dpi', label:'이미지 압축', options:[['0','원본 해상도 유지'],['150','표준 · 150 DPI'],['96','작은 용량 · 96 DPI']]},
 ], 'ZIP 저장');
 if (!answer) return;
 const items = [];
 for (const file of files) {
  status(file.name + ' 여는 중…');
  const result = await upload(file);
  if (result) items.push({name:file.name, pages:getRows(result, file.name)});
 }
 if (!items.length) return;
 status('PDF를 일괄 처리하는 중…');
 saveBlob(await api('batch', {items, ...answer}), 'kovico-pdf-일괄처리.zip');
 status(items.length + '개 PDF를 일괄 처리했습니다.');
}

let recoveryEnabled = false;
let recoveryTimer;
function persistRecovery() {
 return api('recovery', {action:'save', title:data.title, pages:data.pages});
}
function scheduleRecovery() {
 clearTimeout(recoveryTimer);
 if (!recoveryEnabled || !data.pages.length) return;
 recoveryTimer = setTimeout(() => {
  persistRecovery().catch(error => status(error.message));
 }, 500);
}
window.scheduleRecovery = scheduleRecovery;

async function recovery() {
 const {available} = await api('recovery', {action:'check'});
 const options = [];
 if (available) options.push(['restore', '저장된 편집본 열기'], ['clear', '저장된 편집본 삭제 및 자동 저장 끄기']);
 options.push(recoveryEnabled ? ['pause','자동 저장 끄기'] : ['enable','이 세션에서 자동 저장 켜기']);
 const answer = await promptFields('작업 복구', [{name:'action', label:'작업', options}], '확인',
  '자동 저장을 켜면 마지막 편집본 1개를 이 컴퓨터에 암호 없이 저장합니다. 편집본을 다시 열면 페이지와 주석은 복구되며 실행 취소 기록은 새로 시작합니다.');
 if (!answer) return;
 if (answer.action === 'restore') {
  const result = await api('recovery', {action:'restore'});
  if (!result.count) return status('저장된 편집본이 없습니다.');
  commit(() => {
   data = {title:result.title, pages:getRows(result, result.title)};
   selected = 0;
  }, '저장된 편집본을 열었습니다.');
 } else if (answer.action === 'enable') {
  if (data.pages.length) await persistRecovery();
  recoveryEnabled = true;
  status('이 세션에서 작업 복구용 자동 저장을 켰습니다.');
 } else {
  recoveryEnabled = false;
  clearTimeout(recoveryTimer);
  if (answer.action === 'clear') await api('recovery', {action:'clear'});
  status('작업 복구용 자동 저장을 껐습니다.');
 }
}

const advancedActions = [
 ['office', '한글 · Word · Excel을 PDF로 변환', importOffice, true],
 ['batch', '선택한 PDF 일괄 처리', batch, true],
 ['folder', '폴더의 PDF 일괄 처리', () => batch(true), true],
 ['recovery', '작업 복구', recovery, true],
 ['compare', 'PDF 비교', comparePDF],
 ['form', 'PDF 양식 작성', fillForm],
 ['crop', '페이지 자르기', () => setMode('crop')],
 ['deskew', '페이지 기울기 보정', deskew],
 ['header', '머리말 · 페이지 번호', headerFooter],
 ['bookmark', '책갈피', bookmarks],
 ['word', '텍스트를 Word로 내보내기', () => exportFile(data.pages, baseName() + '.docx', {format:'docx'})],
 ['excel', '표를 Excel로 내보내기', () => exportFile(data.pages, baseName() + '.xlsx', {format:'xlsx'})],
];
$('advanced').onclick = () => run(async () => {
 const options = advancedActions.filter(item => item[3] || data.pages.length).map(item => item.slice(0, 2));
 const answer = await promptFields('고급 도구', [{name:'action', label:'작업 선택', options}], '열기');
 if (answer) await advancedActions.find(item => item[0] === answer.action)[2]();
});
