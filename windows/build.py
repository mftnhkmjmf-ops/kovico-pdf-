"""Assemble a Windows x64 installer from downloaded runtime archives."""

import argparse
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile
import zipfile

PROJECT = Path(__file__).resolve().parents[1]
APP_FILES = ("app.py", "document_tools.py", "README.md")
DESKTOP_WHEELS = ("pywebview-6.2.1-", "pythonnet-3.0.5-", "clr_loader-0.2.10-",
                  "cffi-", "pycparser-", "bottle-")


def add_wheel(source, destination):
    with zipfile.ZipFile(source) as wheel:
        wheel.extractall(destination)


def prepare_web(destination, no_logo):
    excluded = "kovico-logo.*" if no_logo else "kovico-logo.jpg"
    shutil.copytree(PROJECT / "web", destination, ignore=shutil.ignore_patterns(excluded))
    if not no_logo:
        return "kovico-logo.ico"

    from PIL import Image, ImageDraw

    icon = Image.new("RGBA", (256, 256))
    draw = ImageDraw.Draw(icon)
    draw.polygon([(45, 16), (161, 16), (211, 66), (211, 240), (45, 240)],
                 fill="#f5f7f9", outline="#425264", width=13)
    draw.line([(160, 21), (160, 70), (207, 70)], fill="#425264", width=11)
    for y in (109, 145, 181):
        draw.line([(81, y), (170, y)], fill="#647483", width=9)
    icon.save(destination / "document.ico",
              sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
              bitmap_format="bmp")

    index = destination / "index.html"
    html = index.read_text(encoding="utf-8").replace('href="/kovico-logo.ico"', 'href="/document.ico"')
    html, replaced = re.subn(r'<span class="brand-logo">.*?</span><strong>PDF</strong>',
                             '<strong class="brand-text">kovico pdf</strong>', html)
    if replaced != 1 or "kovico-logo" in html:
        raise ValueError("Logo-free header could not be assembled")
    index.write_text(html, encoding="utf-8")
    return "document.ico"


def bundle(build, python_zip, wheels, webview_deps, vc_runtime, no_logo):
    runtime = build / "runtime"
    with zipfile.ZipFile(python_zip) as embedded:
        embedded.extractall(runtime)
    (runtime / "python313._pth").write_bytes(b"python313.zip\r\n.\r\n..\r\n")
    for dll in vc_runtime.glob("*.dll"):
        shutil.copy2(dll, runtime / dll.name)
    for wheel in wheels.glob("*.whl"):
        add_wheel(wheel, runtime)
    for prefix in DESKTOP_WHEELS:
        (wheel,) = list(webview_deps.glob(prefix + "*.whl"))
        add_wheel(wheel, runtime)
    (proxy_archive,) = list(webview_deps.glob("proxy_tools-*.tar.gz"))
    with tarfile.open(proxy_archive) as tar:
        members = [member for member in tar.getmembers()
                   if member.isfile() and "/proxy_tools/" in member.name and member.name.endswith(".py")]
        if not members:
            raise ValueError("proxy_tools package modules not found")
        for member in members:
            filename = Path(member.name).name
            target = runtime / "proxy_tools" / filename
            target.parent.mkdir(exist_ok=True)
            with tar.extractfile(member) as source, target.open("wb") as output:
                shutil.copyfileobj(source, output)
    for name in APP_FILES:
        shutil.copy2(PROJECT / name, build / name)
    shutil.copy2(PROJECT / "windows" / "desktop.py", build / "desktop.py")
    shutil.copytree(PROJECT / "tessdata", build / "tessdata")
    icon = prepare_web(build / "web", no_logo)
    for name in ("pythonw.exe", "msvcp140.dll", "webview/__init__.py", "pythonnet/runtime/Python.Runtime.dll",
                 "pymupdf/_extra.pyd", "docx/__init__.py", "olefile/__init__.py", "PIL/__init__.py"):
        if not (runtime / name).is_file():
            raise ValueError(f"Missing Windows runtime file: {name}")
    if not list((runtime / "webview").rglob("WebView2Loader.dll")):
        raise ValueError("WebView2 loader is missing from pywebview")
    return icon


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("python-zip", "pdf-wheels", "desktop-wheels", "webview-bootstrap", "vc-runtime", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--makensis", default="makensis")
    parser.add_argument("--no-logo", action="store_true", help="Build the logo-free edition")
    args = parser.parse_args()
    args.output.resolve().parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="kovico-windows-") as folder:
        stage = Path(folder)
        # Keep the engine and UI together so the desktop runtime can import app.py.
        icon = bundle(stage, args.python_zip, args.pdf_wheels, args.desktop_wheels,
                      args.vc_runtime, args.no_logo)
        subprocess.run([args.makensis, "-V2", f"-DPRODUCT_ICON={stage / 'web' / icon}",
                        f"-DOUTPUT={stage / 'KovicoPDF.exe'}", str(PROJECT / "windows/launcher.nsi")],
                       check=True)
        edition = ["-DNO_LOGO"] if args.no_logo else []
        subprocess.run([args.makensis, "-V2", *edition, f"-DBUILDROOT={stage}",
                        f"-DWEBVIEW_BOOTSTRAP={args.webview_bootstrap.resolve()}",
                        f"-DOUTPUT={args.output.resolve()}", str(PROJECT / "windows/setup.nsi")],
                       check=True)


if __name__ == "__main__":
    main()
