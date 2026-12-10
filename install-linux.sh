#!/usr/bin/env sh
set -eu
src=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
apps=${XDG_DATA_HOME:-"$HOME/.local/share"}
target="$apps/kovico-pdf"
python=${KOVICO_PDF_PYTHON:-python3}
mkdir -p "$target/web" "$apps/applications"
mkdir -p "$target/tessdata"
"$python" -m venv --system-site-packages "$target/runtime"
if [ -d "$src/wheels" ]; then
    set -- --find-links "$src/wheels"
else
    set --
fi
"$target/runtime/bin/python" -m pip install --disable-pip-version-check "$@" -r "$src/requirements.txt"
cp "$src/app.py" "$src/document_tools.py" "$target/"
cp "$src"/web/* "$target/web/"
cp "$src"/tessdata/* "$target/tessdata/"
cat > "$apps/applications/kovico-pdf.desktop" <<EOF
[Desktop Entry]
Name=kovico pdf
Comment=PDF editor
Type=Application
Terminal=false
Exec="$target/runtime/bin/python" "$target/app.py"
Icon=$target/web/kovico-logo.png
Categories=Office;
EOF
printf '%s\n' "kovico pdf installed. Open it from your applications menu."
