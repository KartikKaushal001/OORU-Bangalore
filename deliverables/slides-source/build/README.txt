OORU '27 slides - build sources (Kartik Kaushal)

project/            the deck as published: deck.json, deck.css, one HTML file per slide
build_local.py      assembles the slides into plain HTML pages in out/
render.sh           renders each slide to PNG with headless Chrome and checks the content fits 1080px
out/extract.html    reads the rendered slides and records every box and line of text
build_pptx.mjs      turns that layout into an editable .pptx (needs: npm install pptxgenjs@3.12.0)

PDF: print out/deck_all.html with headless Chrome (--print-to-pdf, no header/footer).
The deck uses the Inter and Sora typefaces (Google Fonts). The .pptx names them; a computer without them substitutes.
