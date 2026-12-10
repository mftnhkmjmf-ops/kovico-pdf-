# kovico pdf 2.2

한국어로 사용할 수 있는 로컬 PDF 편집기입니다. Windows에서는 전용 편집 창이 열립니다. Linux에서는 기본 브라우저에 편집 화면이 열립니다. 문서 처리는 앱을 실행한 컴퓨터에서 이루어집니다.

## Windows 10/11 x64

1. **KovicoPDF-Setup-2.2.0-x64.exe**를 실행합니다.
2. 설치 마법사를 완료한 뒤 시작 메뉴에서 **kovico pdf**를 실행합니다.
3. 편집기는 전용 창에서 열립니다. 앱 제거는 Windows의 **설치된 앱**에서 할 수 있습니다.

현재 사용자 계정에 설치됩니다. Microsoft Edge WebView2 Runtime이 없는 컴퓨터에서는 설치 마법사가 Microsoft 설치 도구를 실행합니다. 이 단계에는 인터넷 연결이 필요할 수 있습니다. 이전 CMD 설치본을 먼저 제거할 필요는 없습니다.

## Linux

Python 3와 venv 모듈을 준비하고, 압축을 푼 폴더에서 `sh install-linux.sh`를 실행합니다. 설치 후 앱 메뉴의 **kovico pdf**를 실행합니다. 이미 설치된 호환 Python 패키지를 재사용합니다. 필요한 패키지가 없으면 처음 설치할 때 인터넷 연결이 필요합니다.

## PDF 편집

- 왼쪽 페이지 목록을 드래그하거나 오른쪽의 이동 버튼을 눌러 순서를 바꿉니다. 목록에서 Delete를 누르면 선택한 페이지가 삭제됩니다. Ctrl+클릭으로 페이지를 추가 선택하고 Shift+클릭으로 범위를 선택합니다.
- 가운데 화면에서 휠로 앞뒤 페이지를 연속해서 보고, Ctrl+휠로 포인터 위치를 기준으로 확대·축소합니다. 하단 페이지 번호를 누르면 원하는 페이지로 이동합니다.
- Ctrl+O로 열고, Ctrl+S로 저장하고, Ctrl+P로 인쇄합니다. Ctrl+F는 검색, Ctrl+Z/Y는 실행 취소·다시 실행, Ctrl+0은 한 페이지 맞춤입니다. 전체 단축키는 상단의 물음표를 누르면 표시됩니다.
- **PDF 병합**으로 파일을 현재 문서에 이어 붙입니다. 추출은 `1, 3-5` 형식을 지원하며, 분할은 PDF 두 개를 ZIP으로 저장합니다.
- 도구를 선택하고 페이지에 텍스트, 메모, 형광펜 또는 손글씨 서명을 추가합니다. 손글씨 서명은 시각적 주석입니다.
- 텍스트 검색·교체·가리기는 선택 가능한 글자가 있는 PDF에서 사용할 수 있습니다. 스캔 이미지의 글자는 OCR을 먼저 실행하세요. 기존 글꼴, 내부 페이지 링크, 인증서 기반 전자서명은 편집 후 유지되지 않을 수 있습니다.
- **내보내기**로 PDF를 저장합니다. 열기 암호를 설정하거나 전체 페이지를 PNG ZIP으로 저장할 수 있습니다. 변경 내용은 편집 탭을 닫거나 새로고침하기 전에 내보내세요.

## 고급 도구

- **한글 · 영문 OCR**은 이미 선택 가능한 문자가 있는 페이지를 건너뜁니다. 이미지에 글자가 작게 찍혔거나 기울어져 있으면 인식 오류가 생길 수 있습니다.
- **영역 가리기**는 선택 영역의 문구와 이미지 픽셀을 제거합니다. 겹친 선이나 주석도 지워질 수 있습니다. **페이지 자르기**는 표시 영역을 좁히므로 민감 정보 제거에는 영역 가리기를 사용하세요.
- 이미지와 직인은 PNG 또는 JPEG를 선택한 다음 삽입할 영역을 드래그하세요. 기울기 보정은 주석·링크·양식을 붙이기 전에 적용할 수 있습니다.
- **PDF 비교**는 페이지 순서대로 화면과 텍스트를 비교합니다. 앞부분에 삽입된 페이지로 인한 순서 이동도 차이로 표시됩니다.
- **PDF 양식 작성**은 기존 PDF에 포함된 텍스트·선택 필드를 지원합니다. 책갈피는 페이지 기준으로 관리하며 저장할 때 한 단계로 내보냅니다.
- **내보내기**에서 이미지 압축을 선택할 수 있습니다. 일괄 처리는 선택한 PDF에 같은 워터마크·열기 암호·압축을 적용해 ZIP으로 저장합니다.
- HWP 5·HWPX 파일에서 본문 텍스트를 가져와 PDF를 만듭니다. 원본 페이지 배치, 이미지, 표 서식을 재현하려면 한글에서 PDF로 저장하세요.
- Word·Excel·ODF 문서를 PDF로 변환하려면 [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/)를 설치하세요. PDF에서 Word로 내보낼 때는 추출한 문장을 저장합니다. Excel로 내보낼 때는 감지된 구분선 표를 시트별로 저장합니다.
- **작업 복구**를 켜면 마지막 편집본 한 개가 이 컴퓨터에 암호 없이 저장됩니다. 복구본을 다시 열면 저장된 페이지와 주석을 편집할 수 있습니다. 실행 취소 기록은 새로 시작합니다.

## 소스에서 실행

```sh
python -m pip install -r requirements.txt
python app.py
```

PyMuPDF는 AGPL-3.0 또는 Artifex 상용 라이선스 조건으로 제공됩니다. 패키지에는 앱 소스가 포함되어 있습니다.

Windows 배포본에 포함된 오픈소스 구성 요소의 소스와 라이선스는 아래에서 확인할 수 있습니다.

- [Python 3.13.11 소스와 라이선스](https://www.python.org/downloads/release/python-31311/)
- [PyMuPDF 1.26.6 소스 배포본](https://pypi.org/project/PyMuPDF/1.26.6/#files)
- [MuPDF 1.26.11 소스 저장소](https://github.com/ArtifexSoftware/mupdf)

OCR 언어 데이터는 [tessdata_fast 4.1.0](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0)에서 가져왔습니다. Apache 2.0 라이선스는 tessdata 폴더에 있습니다.

## Windows 설치 프로그램 빌드

`windows/build.py`를 실행해 Python 3.13 Windows x64 임베디드 ZIP, `requirements.txt`의 Windows용 휠과 의존 휠, `windows/requirements.txt`의 Windows용 휠과 의존 파일, Microsoft WebView2 Evergreen Bootstrapper 및 Visual C++ x64 앱 로컬 DLL 폴더 경로를 지정합니다. pywebview 의존 파일에는 `cffi`, `pycparser`, `bottle` 휠과 `proxy_tools` 소스 압축 파일이 필요합니다. NSIS 3.11로 설치 EXE를 생성합니다.
