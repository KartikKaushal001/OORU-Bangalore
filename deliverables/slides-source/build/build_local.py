"""Assemble the deck's slide files into plain HTML pages for a local render (PDF + per-slide PNG)."""
import json, os, sys
root = os.path.dirname(os.path.abspath(__file__))
idx = json.load(open(os.path.join(root, 'project', 'deck.json'), encoding='utf-8'))
css = open(os.path.join(root, 'project', 'deck.css'), encoding='utf-8').read()
links = ''.join(f'<link rel="stylesheet" href="{f["href"]}">' for f in idx['faces'].values())
# Table defaults that approximate the Slides renderer: hairlines between rows, top-aligned cells.
shell = """<!doctype html><html lang="en"><head><meta charset="utf-8"><title>%s</title>%s<style>
@page { size: 1920px 1080px; margin: 0; }
html, body { margin: 0; padding: 0; background: #F5F1E8; }
section { width: 1920px; height: 1080px; box-sizing: border-box; overflow: hidden; page-break-after: always; break-after: page; }
section:last-of-type { page-break-after: auto; break-after: auto; }
table { border-collapse: collapse; table-layout: fixed; }
td, th { text-align: left; vertical-align: top; border-bottom: 1px solid #DDD3BE; }
aside { display: none; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
%s
</style></head><body>%s</body></html>"""
slides = [open(os.path.join(root, 'project', 'slides', f'{sid}.html'), encoding='utf-8').read() for sid in idx['order']]
out = sys.argv[1] if len(sys.argv) > 1 else root
open(os.path.join(out, 'deck_all.html'), 'w', encoding='utf-8').write(shell % (idx['title'], links, css, '\n'.join(slides)))
for i, s in enumerate(slides, 1):
    open(os.path.join(out, f'slide_{i}.html'), 'w', encoding='utf-8').write(shell % (idx['title'], links, css, s))
print(len(slides), 'slides')
