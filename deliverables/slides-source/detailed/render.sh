#!/bin/bash
# Renders the detailed deck: measures fit, writes per-page previews and the PDF.
D="$(cd "$(dirname "$0")" && pwd)"; CH="/c/Program Files/Google/Chrome/Application/chrome.exe"
"$CH" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=15000 --dump-dom "file:///$(cygpath -m "$D/measure.html")" 2>/dev/null | grep -o 'page 1: content[^<]*' | sed 's/ || /\n/g'
"$CH" --headless=new --disable-gpu --hide-scrollbars --window-size=1920,3240 --virtual-time-budget=9000 --screenshot="$(cygpath -w "$D")\preview_all.png" "file:///$(cygpath -m "$D/OORU27_detailed.html")" 2>/dev/null
python -I -c "
from PIL import Image
im=Image.open(r'$(cygpath -w "$D")\preview_all.png')
for i in range(3): im.crop((0,i*1080,1920,(i+1)*1080)).save(r'$(cygpath -w "$D")\preview_%d.png' % (i+1))
"
[ -n "$1" ] && "$CH" --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=9000 --print-to-pdf="$1" "file:///$(cygpath -m "$D/OORU27_detailed.html")" 2>/dev/null
echo rendered
