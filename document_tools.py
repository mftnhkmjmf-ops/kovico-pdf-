import difflib
import io
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import struct
import textwrap
import tempfile
import zipfile
import zlib
from xml.etree import ElementTree

import pymupdf as pdf
from PIL import Image


TESSDATA = Path(__file__).with_name("tessdata")
PDF_OPTIONS = dict(garbage=4, deflate=True, use_objstms=1)
WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
OFFICE_EXTENSIONS = {".hwp", ".hwpx", ".doc", ".docx", ".xls", ".xlsx", ".odt", ".ods"}


def hwp_paragraphs(data):
    import olefile

    with olefile.OleFileIO(io.BytesIO(data)) as file:
        header = file.openstream("FileHeader").read()
        if not header.startswith(b"HWP Document File") or len(header) < 40:
            raise ValueError("지원하는 HWP 5 형식이 아닙니다.")
        flags, = struct.unpack_from("<I", header, 36)
        if flags & 6:
            raise ValueError("보호된 HWP는 한글에서 PDF로 저장해 주세요.")
        sections = [path for path in file.listdir() if len(path) == 2
                    and path[0] == "BodyText" and re.fullmatch(r"Section[0-9]+", path[1])]
        for name in sorted(sections, key=lambda path: int(path[1][7:])):
            content = file.openstream(name).read()
            if flags & 1:
                limit = 64 * 1024 * 1024
                content = zlib.decompressobj(-15).decompress(content, limit + 1)
                if len(content) > limit:
                    raise ValueError("HWP 본문 섹션이 너무 큽니다.")
            offset = 0
            while offset + 4 <= len(content):
                record, = struct.unpack_from("<I", content, offset)
                offset += 4
                tag, size = record & 0x3ff, record >> 20
                if size == 0xfff:
                    size, = struct.unpack_from("<I", content, offset)
                    offset += 4
                if tag == 67:
                    raw = content[offset:offset+size].decode("utf-16le", errors="replace")
                    visible = []
                    i = 0
                    while i < len(raw):
                        char = raw[i]
                        if ord(char) >= 32:
                            visible.append(char)
                            i += 1
                        elif char in "\x00\n\r\x18\x19\x1e\x1f":
                            visible.append(" ")
                            i += 1
                        else:
                            if char == "\t":
                                visible.append("    ")
                            i += 8
                    text = "".join(visible).strip()
                    if text:
                        yield text
                offset += size


def hwpx_paragraphs(data):
    with zipfile.ZipFile(io.BytesIO(data)) as file:
        sections = [item for item in file.infolist()
                    if re.fullmatch(r"Contents/section[0-9]+\.xml", item.filename)]
        for item in sorted(sections, key=lambda item: int(item.filename[16:-4])):
            if item.file_size > 64 * 1024 * 1024:
                raise ValueError("HWPX 본문 섹션이 너무 큽니다.")
            root = ElementTree.fromstring(file.read(item))
            for paragraph in root.iterfind(".//{*}p"):
                chunks = [run.text or "" for run in paragraph.findall("./{*}run/{*}t")]
                if text := "".join(chunks).strip():
                    yield text


def hangul_pdf(data, suffix):
    paragraphs = hwpx_paragraphs(data) if suffix == ".hwpx" else hwp_paragraphs(data)
    with pdf.open() as doc:
        page = doc.new_page()
        y = 55
        try:
            for paragraph in paragraphs:
                for line in textwrap.wrap(paragraph, width=44):
                    if y > page.rect.height - 46:
                        page = doc.new_page()
                        y = 55
                    page.insert_text((45, y), line, fontsize=11, fontname="korea")
                    y += 17
                y += 5
        except (ElementTree.ParseError, zipfile.BadZipFile, struct.error, zlib.error, OSError) as exc:
            raise ValueError("한글 파일의 본문을 읽을 수 없습니다.") from exc
        if y == 55 and len(doc) == 1:
            raise ValueError("한글 파일에서 변환할 텍스트를 찾지 못했습니다.")
        return doc.tobytes(**PDF_OPTIONS)


def office_pdf(data, suffix):
    if suffix == ".hwpx" or suffix == ".hwp" and data.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
        return hangul_pdf(data, suffix)
    if suffix not in OFFICE_EXTENSIONS:
        raise ValueError("지원하는 문서 형식을 선택해 주세요.")
    executable = shutil.which("soffice") or shutil.which("libreoffice")
    if not executable and os.name == "nt":
        for name in ("ProgramFiles", "ProgramFiles(x86)"):
            root = os.environ.get(name)
            if root and (path := Path(root, "LibreOffice", "program", "soffice.exe")).exists():
                executable = str(path)
                break
    if not executable:
        raise ValueError("문서를 PDF로 변환하려면 LibreOffice를 설치해 주세요.")
    with tempfile.TemporaryDirectory(prefix="kovico-office-") as temp:
        folder = Path(temp)
        source = folder / ("document" + suffix)
        source.write_bytes(data)
        try:
            subprocess.run([executable, "-env:UserInstallation=" + (folder / "profile").as_uri(),
                            "--headless", "--convert-to", "pdf", "--outdir", temp, str(source)],
                           check=True, capture_output=True, timeout=90)
        except (subprocess.SubprocessError, OSError) as exc:
            raise ValueError("LibreOffice 문서 변환을 완료하지 못했습니다.") from exc
        result = folder / "document.pdf"
        if not result.exists():
            raise ValueError("LibreOffice에서 문서를 열 수 없습니다.")
        return result.read_bytes()


def as_image(page, dpi=72, bound=2200, annotations=True):
    scale = min(dpi / 72, bound / max(page.rect.width, page.rect.height))
    return page.get_pixmap(matrix=pdf.Matrix(scale, scale), colorspace=pdf.csRGB, annots=annotations)


def ocr_document(doc, language):
    if language not in {"eng", "kor", "kor+eng"}:
        raise ValueError("지원하는 OCR 언어를 선택해 주세요.")
    output = pdf.open()
    try:
        for page in doc:
            if page.get_text().strip():
                output.insert_pdf(doc, from_page=page.number, to_page=page.number)
                continue
            pixmap = as_image(page, dpi=180, bound=4000, annotations=False)
            pixmap.set_dpi(180, 180)
            with pdf.open(stream=pixmap.pdfocr_tobytes(language=language, tessdata=str(TESSDATA))) as recognized:
                layer = recognized[0]
                for image in layer.get_images():
                    layer.delete_image(image[0])
                output.insert_pdf(doc, from_page=page.number, to_page=page.number)
                target = output[-1]
                # Apply the visually oriented text layer in unrotated page coordinates.
                target.show_pdf_page(target.rect * target.derotation_matrix, recognized, 0,
                                     rotate=target.rotation, keep_proportion=False)
        output.set_toc(doc.get_toc())
        return output.tobytes(**PDF_OPTIONS)
    finally:
        output.close()


def deskew_page(doc, index, angle):
    if not -15 <= angle <= 15:
        raise ValueError("기울기는 -15°부터 15°까지 입력해 주세요.")
    if not angle:
        return
    with pdf.open() as snapshot:
        snapshot.insert_pdf(doc, from_page=index, to_page=index)
        source = snapshot[0]
        if source.first_annot or source.first_widget or source.get_links():
            raise ValueError("기울기 보정은 주석·양식·링크를 추가하기 전에 적용해 주세요.")
        original = source.rect
        doc.delete_page(index)
        target = doc.new_page(pno=index, width=original.width, height=original.height)
        if source.get_contents():
            target.show_pdf_page(target.rect, snapshot, 0, rotate=angle, keep_proportion=True)


def pdf_bytes(doc, settings):
    options = PDF_OPTIONS.copy()
    dpi = int(settings.get("dpi") or 0)
    if dpi and dpi not in {96, 150, 220}:
        raise ValueError("지원하는 이미지 해상도를 선택해 주세요.")
    if password := settings.get("password"):
        if len(password.encode()) > 32:
            raise ValueError("암호는 UTF-8 기준 32바이트까지 입력할 수 있습니다.")
        options.update(encryption=pdf.PDF_ENCRYPT_AES_256, user_pw=password,
                       owner_pw=secrets.token_hex(16))
    original = doc.tobytes(**options)
    if not dpi:
        return original
    with pdf.open(stream=doc.tobytes(**PDF_OPTIONS)) as reduced:
        reduced.rewrite_images(dpi_threshold=dpi + 1, dpi_target=dpi, quality=75)
        compressed = reduced.tobytes(**options)
    return min(original, compressed, key=len)


def compare(first, second):
    changes = []
    for i in range(max(len(first), len(second))):
        if i >= len(first):
            changes.append({"page": i + 1, "summary": "새 페이지"})
            continue
        if i >= len(second):
            changes.append({"page": i + 1, "summary": "삭제된 페이지"})
            continue
        before, after = first[i], second[i]
        a, b = as_image(before, dpi=55), as_image(after, dpi=55)
        text_a, text_b = before.get_text(sort=True), after.get_text(sort=True)
        visual = (a.width, a.height, a.samples) != (b.width, b.height, b.samples)
        diff = [line for line in difflib.unified_diff(text_a.splitlines(), text_b.splitlines(), n=0)
                if line[:1] in {"+", "-"} and not line.startswith(("+++", "---"))]
        if visual or text_a != text_b or before.rect != after.rect:
            changes.append({"page": i + 1, "summary": "페이지 변경", "diff": diff[:100]})
    return changes


def extract_office(doc, kind):
    buffer = io.BytesIO()
    if kind == "docx":
        from docx import Document
        output = Document()
        has_content = False
        for page in doc:
            if page.number:
                output.add_page_break()
            for line in page.get_text(sort=True).splitlines():
                if line.strip():
                    output.add_paragraph(line.strip())
                    has_content = True
        if not has_content:
            raise ValueError("변환할 글자를 찾지 못했습니다. 스캔 PDF는 먼저 OCR을 실행해 주세요.")
        output.save(buffer)
        return buffer.getvalue(), WORD_MIME

    from openpyxl import Workbook
    output = Workbook()
    output.remove(output.active)
    for page in doc:
        for i, table in enumerate(page.find_tables().tables):
            sheet = output.create_sheet(f"P{page.number + 1} Table {i + 1}")
            for row in table.extract():
                sheet.append(row)
                for cell in sheet[sheet.max_row]:
                    if cell.data_type == "f":
                        cell.data_type = "s"
    if not output.sheetnames:
        raise ValueError("Excel로 변환할 표를 찾지 못했습니다. 구분선이 있는 표를 사용해 주세요.")
    output.save(buffer)
    return buffer.getvalue(), EXCEL_MIME


def zip_bytes(items):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as output:
        for name, contents in items:
            output.writestr(name, contents)
    return buffer.getvalue()


def batch_export(items, assemble, settings):
    for index, item in enumerate(items, start=1):
        with assemble(item["pages"]) as doc:
            if watermark := settings.get("watermark"):
                for page in doc:
                    page.insert_text(pdf.Point(25, 44) * page.derotation_matrix, watermark, fontname="korea",
                                     fontsize=22, rotate=page.rotation, fill_opacity=.33)
            name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", item["name"])[:120]
            yield f"{index:03}-{name.removesuffix('.pdf')}.pdf", pdf_bytes(doc, settings)


def recovery_path():
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA", Path.home()))
    else:
        base = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local/share"))
    return base / "kovico-pdf" / "recovery.zip"


def save_recovery(doc, name):
    path = recovery_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    contents = zip_bytes([("name.txt", name.encode()), ("document.pdf", pdf_bytes(doc, {}))])
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
        handle.write(contents)
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def read_recovery():
    path = recovery_path()
    if path.exists():
        with zipfile.ZipFile(path) as data:
            return data.read("name.txt").decode(), data.read("document.pdf")
    return None
