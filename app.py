from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import io
import json
import os
import secrets
import threading
import webbrowser
from urllib.parse import unquote

import document_tools as dt

import pymupdf as pdf

WEB = Path(__file__).with_name("web")
MAX_BODY = 100 * 1024 * 1024
TOKEN = secrets.token_urlsafe(24)
SOURCES = {}
STAMPS = {}
PDF_LOCK = threading.Lock()


def open_pdf(data, password=""):
    doc = pdf.open(stream=data, filetype="pdf")
    if doc.needs_pass and not doc.authenticate(password):
        doc.close()
        raise ValueError("PDF 암호를 확인해 주세요.")
    return doc


def add_source(data, password=""):
    with open_pdf(data, password) as doc:
        count = len(doc)
        if not count:
            raise ValueError("페이지가 없는 PDF입니다.")
        sizes = [(page.rect.width, page.rect.height) for page in doc]
        toc = [(item[1], item[2] - 1) for item in doc.get_toc() if 1 <= item[2] <= count]
    key = secrets.token_hex(16)
    SOURCES[key] = (data, password)
    return {"source": key, "count": count, "toc": toc, "sizes": sizes}


def assemble(rows):
    output = pdf.open()
    sources = {}
    try:
        toc = []
        for number, row in enumerate(rows, start=1):
            key = row.get("source")
            if key:
                if key not in sources:
                    data, password = SOURCES[key]
                    sources[key] = open_pdf(data, password)
                index = int(row["index"])
                output.insert_pdf(sources[key], from_page=index, to_page=index, join_duplicates=False)
            else:
                output.new_page()
            page = output[-1]
            original_rotation = page.rotation
            for op in row.get("edits", []):
                page.set_rotation((original_rotation + int(op.get("rotation", 0))) % 360)
                if op["kind"] == "deskew":
                    dt.deskew_page(output, len(output) - 1, float(op["angle"]))
                    page = output[-1]
                    original_rotation = (page.rotation - int(op.get("rotation", 0))) % 360
                else:
                    edit(page, op)
            page.set_rotation((original_rotation + int(row.get("rotation", 0))) % 360)
            toc.extend([1, title, number] for title in row.get("bookmarks", []))
        if toc:
            output.set_toc(toc)
        return output
    except Exception:
        output.close()
        raise
    finally:
        for source in sources.values():
            source.close()


def edit(page, op):
    kind = op["kind"]
    bounds = page.rect
    rotation = page.derotation_matrix

    def point(pair):
        return pdf.Point(pair[0] * bounds.width, pair[1] * bounds.height) * rotation

    def rectangle(start, end):
        region = pdf.Rect(point(start), point(end))
        region.normalize()
        return region

    if kind in {"replace", "redact"}:
        matches = page.search_for(op["query"])
        if not matches:
            raise ValueError("페이지에서 해당 문구를 찾을 수 없습니다.")
        replacement = []
        if kind == "replace" and op["text"]:
            blocks = page.get_text("dict", flags=pdf.TEXTFLAGS_DICT & ~pdf.TEXT_PRESERVE_IMAGES)["blocks"]
            spans = [span for block in blocks for line in block.get("lines", []) for span in line["spans"]]
            for region in matches:
                span = next((item for item in spans if region.intersects(pdf.Rect(item["bbox"]))), None)
                size = span["size"] if span else region.height * .72
                color = pdf.sRGB_to_pdf(span["color"]) if span else (.12, .14, .2)
                baseline = span["origin"][1] if span else region.y1 - 2
                width = pdf.get_text_length(op["text"], fontname="korea", fontsize=size)
                replacement.append(((region.x0, baseline), min(size, size * region.width / max(width, 1)), color))
        for region in matches:
            page.add_redact_annot(region, fill=False if kind == "replace" else (0, 0, 0))
        page.apply_redactions(images=pdf.PDF_REDACT_IMAGE_NONE, graphics=pdf.PDF_REDACT_LINE_ART_NONE)
        for point_at, size, color in replacement:
            page.insert_text(point_at, op["text"], fontsize=size, fontname="korea", color=color)
    elif kind in {"area-redact", "crop", "stamp"}:
        region = rectangle(op["start"], op["end"])
        if min(region.width, region.height) < 2:
            raise ValueError("편집할 영역을 더 넓게 선택해 주세요.")
        if kind == "crop":
            offset = page.cropbox.tl
            page.set_cropbox(region + (offset.x, offset.y, offset.x, offset.y))
        elif kind == "stamp":
            page.insert_image(region, stream=STAMPS[op["image"]], rotate=page.rotation)
        else:
            for annot in list(page.annots() or ()):
                if annot.rect.intersects(region):
                    page.delete_annot(annot)
            for widget in list(page.widgets() or ()):
                if widget.rect.intersects(region):
                    page.delete_widget(widget)
            for link in page.get_links():
                if link["from"].intersects(region):
                    page.delete_link(link)
            page.add_redact_annot(region, fill=(0, 0, 0))
            page.apply_redactions(images=pdf.PDF_REDACT_IMAGE_PIXELS,
                                  graphics=pdf.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED)
    elif kind == "form":
        widget = list(page.widgets() or ())[int(op["widget"])]
        widget.field_value = op["value"]
        widget.update()
    elif kind == "highlight":
        region = rectangle(op["start"], op["end"])
        if not region.is_empty:
            page.add_highlight_annot(region)
    elif kind == "ink":
        points = [tuple(point(pair)) for pair in op["points"]]
        if len(points) > 1:
            annot = page.add_ink_annot([points])
            annot.set_colors(stroke=(.21, .25, .78))
            annot.set_border(width=2)
            annot.update()
    elif kind == "note":
        page.add_text_annot(point(op["start"]), op["text"])
    elif kind in {"text", "watermark"}:
        page.insert_text(point(op["start"]), op["text"], fontsize=op.get("size", 16),
                         fontname="korea", color=(.22, .24, .68), rotate=page.rotation,
                         fill_opacity=.28 if kind == "watermark" else 1)


def sample():
    with pdf.open() as doc:
        palette = [(0.25, .23, .75), (.10, .44, .38), (.54, .29, .46)]
        for i, (title, color) in enumerate(zip(("Project Overview", "Research Notes", "Next Steps"), palette)):
            page = doc.new_page()
            page.draw_rect(pdf.Rect(48, 49, 547, 233), fill=color, color=None)
            page.insert_text((72, 94), "KOVICO PDF / SAMPLE PROJECT", fontsize=11, color=(1, 1, 1))
            page.insert_text((72, 166), title, fontsize=34, color=(1, 1, 1))
            for y, heading, body in [
                (290, "Purpose", "This sample document is ready to edit, reorder, and export."),
                (400, "Working notes", "Use the page panel to arrange pages for your next review."),
                (510, "Deliverables", "Export the finished document when you are ready to share."),
            ]:
                page.insert_text((54, y), heading, fontsize=17, color=color)
                page.insert_text((54, y + 29), body, fontsize=11, color=(.2, .22, .27))
                page.draw_line((54, y + 51), (540, y + 51), color=(.86, .86, .91))
            page.insert_text((54, 778), f"KOVICO PDF  /  {i + 1:02}", fontsize=10, color=color)
        return doc.tobytes()


class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, data, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        try:
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def send_json(self, data, status=200):
        self.send_bytes(json.dumps(data, ensure_ascii=False).encode(), "application/json", status)

    def local_host(self):
        return self.headers.get("Host") in {
            f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"
        }

    def do_GET(self):
        if not self.local_host():
            self.send_error(403)
            return
        assets = {"/": ("index.html", "text/html; charset=utf-8"),
                  "/app.js": ("app.js", "text/javascript; charset=utf-8"),
                  "/viewer.js": ("viewer.js", "text/javascript; charset=utf-8"),
                  "/layout.js": ("layout.js", "text/javascript; charset=utf-8"),
                  "/advanced.js": ("advanced.js", "text/javascript; charset=utf-8"),
                  "/style.css": ("style.css", "text/css; charset=utf-8"),
                  "/kovico-logo.png": ("kovico-logo.png", "image/png"),
                  "/kovico-logo.ico": ("kovico-logo.ico", "image/x-icon"),
                  "/document.ico": ("document.ico", "image/x-icon")}
        asset = assets.get(self.path)
        if not asset:
            self.send_error(404)
            return
        name, mime = asset
        path = WEB / name
        if not path.is_file():
            self.send_error(404)
            return
        data = path.read_bytes()
        if name == "index.html":
            data = data.replace(b"__SESSION_TOKEN__", TOKEN.encode())
        self.send_bytes(data, mime)

    def do_POST(self):
        if not self.local_host() or self.headers.get("X-Kovico-Token") != TOKEN:
            self.send_error(403)
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 <= size <= MAX_BODY:
                raise ValueError("파일당 최대 100 MB를 열 수 있습니다.")
            body = self.rfile.read(size)
            with PDF_LOCK:
                self.process_request(body)
        except (ValueError, RuntimeError, KeyError, OverflowError, IndexError, OSError) as exc:
            self.send_json({"error": str(exc)}, 400)

    def process_request(self, body):
        if self.path == "/api/upload":
            self.send_json(add_source(body, unquote(self.headers.get("X-PDF-Password", ""))))
            return
        if self.path == "/api/office":
            suffix = self.headers.get("X-Office-Ext", "").lower()
            self.send_json(add_source(dt.office_pdf(body, suffix)))
            return
        if self.path == "/api/stamp":
            with dt.Image.open(io.BytesIO(body), formats=["PNG", "JPEG"]) as image:
                image.thumbnail((2160, 2160))
                buffer = io.BytesIO()
                image.convert("RGBA").save(buffer, format="PNG")
            key = secrets.token_hex(16)
            STAMPS[key] = buffer.getvalue()
            self.send_json({"image": key})
            return
        if self.path == "/api/sample":
            self.send_json(add_source(sample()))
            return
        config = json.loads(body)
        if self.path == "/api/desktop-pdf":
            self.desktop_pdf(config)
            return
        if self.path == "/api/recovery":
            self.recovery(config)
            return
        if self.path == "/api/batch":
            data = dt.zip_bytes(dt.batch_export(config["items"], assemble, config))
            self.send_bytes(data, "application/zip")
            return
        with assemble(config["pages"]) as doc:
            if self.path == "/api/render":
                page = doc[0]
                limit = max(100, min(2600, int(config.get("width", 900))))
                scale = min(limit / page.rect.width, 3100 / page.rect.height)
                data = page.get_pixmap(matrix=pdf.Matrix(scale, scale), alpha=False).tobytes("png")
                self.send_bytes(data, "image/png")
            elif self.path == "/api/search":
                query = " ".join(config["query"].casefold().split())
                self.send_json([i for i, page in enumerate(doc) if query in " ".join(page.get_text().casefold().split())])
            elif self.path == "/api/fields":
                self.send_json(self.field_specs(doc[0]))
            elif self.path == "/api/compare":
                with assemble(config["other"]) as other:
                    self.send_json(dt.compare(doc, other))
            elif self.path == "/api/ocr":
                self.send_json(add_source(dt.ocr_document(doc, config["language"])))
            elif self.path == "/api/export":
                self.export(doc, config)
            else:
                self.send_error(404)

    def desktop_pdf(self, config):
        path = getattr(self.server, "desktop_pdf", None)
        if path is None:
            self.send_json({})
            return
        if config.get("info"):
            self.send_json({"name": path.name})
            return
        with path.open("rb") as file:
            data = file.read(MAX_BODY + 1)
        if len(data) > MAX_BODY:
            raise ValueError("파일당 최대 100 MB를 열 수 있습니다.")
        password = unquote(self.headers.get("X-PDF-Password", ""))
        result = add_source(data, password)
        self.server.desktop_pdf = None
        self.send_json({**result, "name": path.name})

    @staticmethod
    def field_specs(page):
        fields = []
        supported = {"Text", "CheckBox", "RadioButton", "ComboBox", "ListBox"}
        for i, widget in enumerate(page.widgets() or ()):
            if widget.field_type_string not in supported or widget.field_flags & pdf.PDF_FIELD_IS_READ_ONLY:
                continue
            choices = widget.choice_values or []
            if widget.field_type_string in {"CheckBox", "RadioButton"}:
                choices = ["Off", widget.on_state()]
            fields.append({"index": i, "name": widget.field_label or widget.field_name,
                           "value": widget.field_value, "choices": choices})
        return fields

    def recovery(self, config):
        action = config["action"]
        if action == "save":
            with assemble(config["pages"]) as doc:
                dt.save_recovery(doc, config["title"])
        elif action == "clear":
            dt.recovery_path().unlink(missing_ok=True)
        elif action == "check":
            self.send_json({"available": dt.recovery_path().exists()})
            return
        elif action == "restore":
            value = dt.read_recovery()
            if value:
                title, contents = value
                self.send_json({**add_source(contents), "title": title})
                return
        self.send_json({})

    def export(self, doc, config):
        kind = config.get("format")
        if kind in {"docx", "xlsx"}:
            data, mime = dt.extract_office(doc, kind)
            self.send_bytes(data, mime)
        elif kind == "png":
            data = dt.zip_bytes((f"page-{i + 1:03}.png", dt.as_image(page, 130).tobytes("png"))
                                for i, page in enumerate(doc))
            self.send_bytes(data, "application/zip")
        elif config.get("split"):
            with assemble(config["split"]) as second:
                data = dt.zip_bytes([("part-1.pdf", dt.pdf_bytes(doc, config)),
                                     ("part-2.pdf", dt.pdf_bytes(second, config))])
            self.send_bytes(data, "application/zip")
        else:
            self.send_bytes(dt.pdf_bytes(doc, config), "application/pdf")

    def log_message(self, *_args):
        pass


def launch_browser(url):
    if os.name == "nt":
        try:
            os.startfile(url)
            return
        except OSError:
            pass
    try:
        if webbrowser.open(url):
            return
    except (OSError, webbrowser.Error):
        pass
    print("Open this address in your browser: " + url, flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"kovico pdf is running at: {url}", flush=True)
        print("If the browser does not open, copy the address above into Edge or Chrome."
              " Keep this window open while editing.", flush=True)
        if not args.no_browser:
            threading.Timer(.25, launch_browser, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
