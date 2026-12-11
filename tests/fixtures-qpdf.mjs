// Fixtures for the qpdf-based PDF tools (protect, unlock, compress, metadata, organize, page numbers, watermark, repair).
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { PDFDocument, PDFName, PDFString, StandardFonts, degrees } from 'pdf-lib';
import { qpdf } from './qpdf-node.mjs';

const FIXED_DATE = new Date('2024-03-05T10:20:30Z');

async function run(args, input) {
  const result = await qpdf([...args, 'in.pdf', 'out.pdf'], { 'in.pdf': input }, ['out.pdf']);
  if (result.code !== 0 && result.code !== 3) throw new Error(`qpdf ${args.join(' ')} failed: ${result.stderr}`);
  return result.files['out.pdf'];
}

export async function writeQpdfFixtures(dir) {
  const two = await readFile(`${dir}/two.pdf`);

  // Encrypted inputs: AES-256 with an open password, legacy RC4-128, AES-128 like e-Aadhaar, and owner-only restrictions.
  await writeFile(`${dir}/protected.pdf`, await run(['--encrypt', 'open sesame', 'owner-pw', '256', '--'], two));
  await writeFile(`${dir}/protected-rc4.pdf`, await run(['--allow-weak-crypto', '--encrypt', 'legacy', 'owner-pw', '128', '--use-aes=n', '--'], two));
  await writeFile(`${dir}/EAadhaar_2024.pdf`, await run(['--encrypt', 'SURE1990', 'uidai-owner', '128', '--use-aes=y', '--'], two));
  await writeFile(`${dir}/restricted.pdf`, await run(['--encrypt', '', 'owner-only', '256', '--print=none', '--modify=none', '--extract=n', '--'], two));

  // Metadata in both places a PDF keeps it: the Info dictionary and an XMP stream.
  {
    const pdf = await PDFDocument.load(two, { updateMetadata: false });
    pdf.setTitle('Rapport annuel - Café 私密');
    pdf.setAuthor('Zoë Ångström');
    pdf.setSubject('Fixture subject line');
    pdf.setKeywords(['alpha', 'beta', 'gamma']);
    pdf.setCreator('Fixture Writer 2.1');
    pdf.setProducer('Fixture Producer 9');
    pdf.setCreationDate(FIXED_DATE);
    pdf.setModificationDate(FIXED_DATE);
    pdf.getInfoDict().set(PDFName.of('Company'), pdf.context.obj('PRIVATE_FIXTURE_COMPANY'));
    const xmp = '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>PRIVATE_FIXTURE_XMP_AUTHOR</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
    const stream = pdf.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' });
    pdf.catalog.set(PDFName.of('Metadata'), pdf.context.register(stream));
    await writeFile(`${dir}/metadata-rich.pdf`, await pdf.save());
  }

  // Page geometry that placement code gets wrong: landscape, a /Rotate 90 page, a MediaBox that does not start at 0,0, and a tiny page.
  {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const label = (page, text) => page.drawText(text, { x: page.getMediaBox().x + 30, y: page.getMediaBox().y + page.getMediaBox().height / 2, size: 14, font });
    label(pdf.addPage([595.28, 841.89]), 'GEOMETRY_PORTRAIT');
    label(pdf.addPage([841.89, 595.28]), 'GEOMETRY_LANDSCAPE');
    const rotated = pdf.addPage([595.28, 841.89]);
    rotated.setRotation(degrees(90));
    label(rotated, 'GEOMETRY_ROTATED');
    const offset = pdf.addPage([612, 792]);
    offset.setMediaBox(100, 100, 612, 792);
    label(offset, 'GEOMETRY_OFFSET');
    label(pdf.addPage([200, 120]), 'GEOMETRY_TINY');
    await writeFile(`${dir}/geometry.pdf`, await pdf.save());
  }

  // A text-heavy document written the way many generators write it: no stream compression, no object streams.
  {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (let p = 0; p < 20; p += 1) {
      const page = pdf.addPage([595.28, 841.89]);
      for (let l = 0; l < 60; l += 1) page.drawText(`Line ${l} of page ${p + 1}: the quick brown fox jumps over the lazy dog, again and again.`, { x: 40, y: 800 - l * 13, size: 9, font });
    }
    await writeFile(`${dir}/uncompressed.pdf`, await run(['--stream-data=uncompress', '--object-streams=disable'], await pdf.save({ useObjectStreams: false })));
  }

  // Damage: every xref offset wrong (junk inserted after the header and a bad startxref), and a file cut off before its end.
  {
    const pdf = await PDFDocument.load(two);
    const classic = Buffer.from(await pdf.save({ useObjectStreams: false })).toString('latin1');
    const header = classic.indexOf('\n') + 1;
    const shifted = classic.slice(0, header) + '% junk inserted by a broken mail gateway\n'.repeat(3) + classic.slice(header);
    await writeFile(`${dir}/damaged.pdf`, Buffer.from(shifted.replace(/startxref\s+\d+/, 'startxref\n999999'), 'latin1'));
    // Cut inside the last page's objects, so the trailer, the xref table and part of the content are gone.
    await writeFile(`${dir}/truncated.pdf`, Buffer.from(classic.slice(0, Math.floor(classic.length * 0.7)), 'latin1'));
  }

  // A large document (about 25 MB of distinct photo pages) for the big-file path.
  {
    const pdf = await PDFDocument.create();
    const jpg = await readFile(`${dir}/scan.jpg`);
    for (let p = 0; p < 20; p += 1) {
      const page = pdf.addPage([595.28, 841.89]);
      // Distinct bytes per page so nothing can be deduplicated away.
      page.drawImage(await pdf.embedJpg(Buffer.concat([jpg.subarray(0, jpg.length - 2), Buffer.from(`PAGE${p}`), jpg.subarray(jpg.length - 2)])), { x: 0, y: 0, width: 595.28, height: 841.89 });
    }
    await writeFile(`${dir}/large.pdf`, await pdf.save());
  }

  // A report with two 4000x3000 camera photos stored as high-quality JPEG, about 6 MB: the case Strong compression must shrink.
  const report = await PDFDocument.create({ updateMetadata: false });
  const reportFont = await report.embedFont(StandardFonts.Helvetica);
  const sources = ['mandelbrot=size=4000x3000:rate=1', 'testsrc2=size=4000x3000:rate=1'];
  for (const [index, source] of sources.entries()) {
    const photo = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', source, '-vf', 'gblur=sigma=2,noise=alls=8:allf=t', '-frames:v', '1', '-q:v', '3', '-f', 'image2', '-c:v', 'mjpeg', '-'], { maxBuffer: 64 * 1024 * 1024 });
    const page = report.addPage([595.28, 841.89]);
    page.drawText(`PRIVATE_FIXTURE_photo_${index}`, { x: 40, y: 790, size: 14, font: reportFont });
    page.drawImage(await report.embedJpg(photo), { x: 40, y: 380, width: 515, height: 386 });
  }
  await writeFile(`${dir}/photo-report.pdf`, await report.save());

  // A reviewed letter: a sticky note with a pop-up and a highlight (both with author and date), an XMP block on the page
  // and an attached spreadsheet, besides the usual document information. Also an owner-restricted copy.
  const letter = await PDFDocument.create({ updateMetadata: false });
  letter.setTitle('Offer letter - draft 3'); letter.setAuthor('PRIVATE_FIXTURE_AUTHOR'); letter.setCreator('Fixture Writer 2.1'); letter.setProducer('Fixture Producer 9');
  letter.setCreationDate(FIXED_DATE); letter.setModificationDate(FIXED_DATE);
  const letterFont = await letter.embedFont(StandardFonts.Helvetica);
  const letterPage = letter.addPage([595.28, 841.89]);
  letterPage.drawText('PRIVATE_FIXTURE_letter_body', { x: 60, y: 760, size: 18, font: letterFont });
  const lctx = letter.context;
  const note = lctx.register(lctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [60, 700, 80, 720], T: PDFString.of('PRIVATE_FIXTURE_REVIEWER'), Contents: PDFString.of('PRIVATE_FIXTURE_COMMENT check the salary'), M: PDFString.of("D:20241102093000+05'30'") }));
  const popup = lctx.register(lctx.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [90, 640, 250, 720], Parent: note }));
  lctx.lookup(note).set(PDFName.of('Popup'), popup);
  const highlight = lctx.register(lctx.obj({ Type: 'Annot', Subtype: 'Highlight', Rect: [58, 755, 330, 782], QuadPoints: [58, 782, 330, 782, 58, 755, 330, 755], C: [1, 1, 0], T: PDFString.of('PRIVATE_FIXTURE_REVIEWER'), CreationDate: PDFString.of('D:20241103100000Z') }));
  const link = lctx.register(lctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 600, 200, 620], Border: [0, 0, 0], A: { S: 'URI', URI: PDFString.of('https://example.com/') } }));
  letterPage.node.set(PDFName.of('Annots'), lctx.obj([note, popup, highlight, link]));
  const pageXmp = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>PRIVATE_FIXTURE_PAGE_XMP</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>';
  letterPage.node.set(PDFName.of('Metadata'), lctx.register(lctx.stream(pageXmp, { Type: 'Metadata', Subtype: 'XML' })));
  letter.catalog.set(PDFName.of('Metadata'), lctx.register(lctx.stream(pageXmp.replace('PAGE_XMP', 'DOC_XMP'), { Type: 'Metadata', Subtype: 'XML' })));
  await letter.attach(Buffer.from('PRIVATE_FIXTURE_ATTACHMENT,100\n'), 'salary-notes.csv', { mimeType: 'text/csv', creationDate: FIXED_DATE, modificationDate: FIXED_DATE });
  const commented = await letter.save({ useObjectStreams: false });
  await writeFile(`${dir}/commented.pdf`, commented);
  await writeFile(`${dir}/commented-restricted.pdf`, await run(['--encrypt', '', 'owner-only', '256', '--print=none', '--modify=none', '--extract=n', '--'], commented));

  return ['commented.pdf', 'commented-restricted.pdf', 'photo-report.pdf', 'protected.pdf', 'protected-rc4.pdf', 'EAadhaar_2024.pdf', 'restricted.pdf', 'metadata-rich.pdf', 'geometry.pdf', 'uncompressed.pdf', 'damaged.pdf', 'truncated.pdf', 'large.pdf'];
}
