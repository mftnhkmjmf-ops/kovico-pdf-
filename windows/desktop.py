"""Launch the local PDF editor in its own Windows window."""

import ctypes
import os
import subprocess
import tempfile
from pathlib import Path
import sys
import threading
import traceback

from http.server import ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
PLAIN_ICON = ROOT / "web" / "document.ico"
NO_LOGO = PLAIN_ICON.is_file()
WINDOW_ICON = PLAIN_ICON if NO_LOGO else ROOT / "web" / "kovico-logo.ico"
APP_KEY = "KovicoPDFDesktopNoLogo" if NO_LOGO else "KovicoPDFDesktop"
DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / APP_KEY
MUTEX_NAME = "Local\\" + APP_KEY


def notify(message):
    ctypes.windll.user32.MessageBoxW(None, message, "kovico pdf", 0x10)


def start_window(path=None):
    argv = [sys.executable, str(ROOT / "desktop.py")]
    if path is not None:
        argv.append(str(path))
    subprocess.Popen(argv, cwd=ROOT)


class DesktopAPI:
    def __init__(self, server, open_dialog):
        self._server = server
        self._open_dialog = open_dialog
        self._window = None

    def new_window(self):
        start_window()

    def choose_documents(self, reuse_empty_window):
        paths = self._window.create_file_dialog(
            self._open_dialog, allow_multiple=True, file_types=("PDF 문서 (*.pdf)",)
        )
        if not paths:
            return False
        if reuse_empty_window:
            self._server.desktop_pdf = Path(paths[0])
            paths = paths[1:]
        for path in paths:
            start_window(path)
        return reuse_empty_window

    def set_document_title(self, title):
        self._window.set_title(f"{title[:180]} — kovico pdf" if title else "kovico pdf")


def run(initial_pdf=None):
    import webview
    from webview.platforms import winforms

    if not winforms.is_chromium:
        raise RuntimeError("Microsoft Edge WebView2 Runtime이 필요합니다. 설치 마법사를 다시 실행해 주세요.")

    from System import Action
    from app import Handler

    ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Kovico.PDF.Desktop.NoLogo" if NO_LOGO else "Kovico.PDF.Desktop")
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = False
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.desktop_pdf = initial_pdf
        bridge = DesktopAPI(server, webview.FileDialog.OPEN)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            window = webview.create_window("kovico pdf", f"http://127.0.0.1:{server.server_port}/",
                                           width=1280, height=840, min_size=(730, 485), js_api=bridge)
            bridge._window = window

            def configure_zoom():
                control = window.native.webview

                def use_document_zoom():
                    if control.CoreWebView2:
                        control.CoreWebView2.Settings.IsZoomControlEnabled = False

                control.Invoke(Action(use_document_zoom))

            window.events.loaded += configure_zoom
            # A separate process and WebView profile let each document close independently.
            with tempfile.TemporaryDirectory(prefix="kovico-webview-", ignore_cleanup_errors=True) as profile:
                webview.start(gui="edgechromium", icon=str(WINDOW_ICON),
                              private_mode=True, storage_path=profile)
        finally:
            server.shutdown()
            worker.join()


def main():
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p)
    kernel.CreateMutexW.restype = ctypes.c_void_p
    kernel.CloseHandle.argtypes = (ctypes.c_void_p,)
    handle = kernel.CreateMutexW(None, False, MUTEX_NAME)
    if not handle:
        notify("앱 실행 상태를 확인할 수 없습니다.")
        return
    # Keep the shared handle for the installer while allowing other app windows to start.
    log_path = DATA / f"startup-{os.getpid()}.log"
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        with log_path.open("w", encoding="utf-8", buffering=1) as log:
            original_streams = sys.stdout, sys.stderr
            sys.stdout = sys.stderr = log
            try:
                paths = [Path(value).resolve() for value in sys.argv[1:]]
                if any(path.suffix.lower() != ".pdf" or not path.is_file() for path in paths):
                    raise ValueError("열 수 있는 PDF 파일을 선택해 주세요.")
                for path in paths[1:]:
                    start_window(path)
                run(paths[0] if paths else None)
            except Exception:
                traceback.print_exc()
                raise
            finally:
                sys.stdout, sys.stderr = original_streams
        log_path.unlink(missing_ok=True)
    except Exception as error:
        notify(f"kovico pdf를 시작할 수 없습니다.\n\n{error}\n\n진단 로그: {log_path}")
    finally:
        kernel.CloseHandle(handle)


if __name__ == "__main__":
    main()
