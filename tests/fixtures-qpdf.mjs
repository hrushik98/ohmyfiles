// Fixtures for the qpdf-based PDF tools (protect, unlock, compress, metadata, organize, page numbers, watermark, repair).
import { readFile, writeFile } from 'node:fs/promises';
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';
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

  return ['protected.pdf', 'protected-rc4.pdf', 'EAadhaar_2024.pdf', 'restricted.pdf', 'metadata-rich.pdf', 'geometry.pdf', 'uncompressed.pdf', 'damaged.pdf', 'truncated.pdf', 'large.pdf'];
}
