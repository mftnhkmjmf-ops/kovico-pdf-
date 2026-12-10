"""Launch the local PDF editor in its own Windows window."""

import ctypes
import os
from pathlib import Path
import sys
import threading
import traceback

from http.server import ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ["LOCALAPPDATA"]) / "KovicoPDFDesktop"
MUTEX_NAME = r"Local\KovicoPDFDesktop"


def notify(message):
    ctypes.windll.user32.MessageBoxW(None, message, "kovico pdf", 0x10)


def run():
    import webview
    from webview.platforms import winforms

    if not winforms.is_chromium:
        raise RuntimeError("Microsoft Edge WebView2 Runtime이 필요합니다. 설치 마법사를 다시 실행해 주세요.")

    from System import Action
    from app import Handler

    ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Kovico.PDF.Desktop")
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = False
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            window = webview.create_window("kovico pdf", f"http://127.0.0.1:{server.server_port}/",
                                           width=1280, height=840, min_size=(730, 485))

            def configure_zoom():
                control = window.native.webview

                def use_document_zoom():
                    if control.CoreWebView2:
                        control.CoreWebView2.Settings.IsZoomControlEnabled = False

                control.Invoke(Action(use_document_zoom))

            window.events.loaded += configure_zoom
            webview.start(gui="edgechromium", icon=str(ROOT / "web" / "kovico-logo.ico"),
                          private_mode=False, storage_path=str(DATA / "webview"))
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
    if ctypes.get_last_error() == 183:
        kernel.CloseHandle(handle)
        notify("kovico pdf가 이미 실행 중입니다. 작업 표시줄에서 열어 주세요.")
        return

    log_path = DATA / "startup.log"
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        with log_path.open("w", encoding="utf-8", buffering=1) as log:
            original_streams = sys.stdout, sys.stderr
            sys.stdout = sys.stderr = log
            try:
                run()
            except Exception:
                traceback.print_exc()
                raise
            finally:
                sys.stdout, sys.stderr = original_streams
    except Exception as error:
        notify(f"kovico pdf를 시작할 수 없습니다.\n\n{error}\n\n진단 로그: {log_path}")
    finally:
        kernel.CloseHandle(handle)


if __name__ == "__main__":
    main()
