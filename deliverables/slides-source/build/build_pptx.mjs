// Builds an editable PowerPoint from the layout extracted from the rendered slides.
// Every painted box becomes a native shape and every paragraph a native text box; nothing is an image.
import fs from 'node:fs';
import PptxGenJS from 'pptxgenjs';

const [, , jsonPath, outPath] = process.argv;
const slides = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const IN = v => v / 144;          // 1920 px across a 13.333 in slide
const PT = v => v / 2;            // so 1 px = 0.5 pt
const pptx = new PptxGenJS();
pptx.defineLayout({ name: 'W169', width: 13.3333, height: 7.5 });
pptx.layout = 'W169';
pptx.author = 'Kartik Kaushal';
pptx.title = 'OORU ’27 Attendee Growth Strategy';
pptx.subject = 'RISA Growth APM Assignment · Challenge A';

for (const s of slides) {
  const slide = pptx.addSlide();
  slide.background = { color: s.bg || 'F5F1E8' };
  for (const b of s.shapes) {
    const opt = { x: IN(b.x), y: IN(b.y), w: IN(b.w), h: IN(b.h), fill: b.fill ? { color: b.fill } : { type: 'none' }, line: b.line ? { color: b.line, width: Math.max(0.5, PT(b.lw)) } : { type: 'none' } };
    if (b.radius > 0) slide.addShape(pptx.ShapeType.roundRect, { ...opt, rectRadius: Math.min(IN(b.radius), IN(Math.min(b.w, b.h)) / 2) });
    else slide.addShape(pptx.ShapeType.rect, opt);
  }
  for (const t of s.texts) {
    const runs = [];
    t.lines.forEach((line, li) => line.forEach((r, ri) => runs.push({ text: r.text, options: {
      bold: r.bold, italic: r.italic, color: r.color || '26332F', fontFace: r.font || 'Inter', fontSize: PT(r.size), charSpacing: r.ls ? PT(r.ls) : undefined,
      breakLine: ri === line.length - 1 && li < t.lines.length - 1 } })));
    slide.addText(runs, { x: IN(t.x), y: IN(t.y), w: IN(t.w), h: IN(t.lh * t.lines.length), margin: 0, valign: 'top', align: t.align,
      wrap: false, fit: 'none', lineSpacing: PT(t.lh), paraSpaceBefore: 0, paraSpaceAfter: 0 });
  }
  if (s.notes.trim()) slide.addNotes(s.notes.trim());
}
await pptx.writeFile({ fileName: outPath });
console.log('written', outPath, 'slides', slides.length, 'shapes', slides.map(s => s.shapes.length).join('/'), 'text boxes', slides.map(s => s.texts.length).join('/'));
