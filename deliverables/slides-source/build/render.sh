#!/bin/bash
D="$(cd "$(dirname "$0")" && pwd)"
python -I "$D/build_local.py" "$D/out" >/dev/null
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"; W=$(cygpath -w "$D/out")
for i in 1 2 3; do "$CH" --headless=new --disable-gpu --hide-scrollbars --window-size=1920,1080 --virtual-time-budget=6000 --screenshot="$W\slide_$i.png" "file:///$(cygpath -m "$D/out/slide_$i.html")" 2>/dev/null; done
# overflow check: how far the content runs past the 1080px slide
cat > "$D/out/measure.html" <<HTML
<!doctype html><meta charset="utf-8"><body><script>
(async()=>{const out=[];for(const i of [1,2,3]){const f=document.createElement('iframe');f.style.cssText='width:1920px;height:1080px;border:0';f.src='slide_'+i+'.html';document.body.appendChild(f);await new Promise(r=>f.onload=r);await f.contentDocument.fonts.ready;await new Promise(r=>setTimeout(r,800));const s=f.contentDocument.querySelector('section');let max=0;s.querySelectorAll('*').forEach(e=>{if(e.tagName!=='ASIDE'){const b=e.getBoundingClientRect();if(b.height>0)max=Math.max(max,b.bottom)}});out.push('slide '+i+': content bottom '+Math.round(max)+' (limit 1052), scrollH '+s.scrollHeight);}
document.title=out.join(' | ');document.body.innerHTML='<pre id=r>'+out.join('\n')+'</pre>';})();
</script>
HTML
"$CH" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=12000 --dump-dom "file:///$(cygpath -m "$D/out/measure.html")" 2>/dev/null | grep -o 'slide [0-9]: content[^<|]*'
