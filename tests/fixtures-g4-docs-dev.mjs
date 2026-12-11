// Fixtures for the document, spreadsheet, archive, text and developer tools (QA slice g4-docs-dev).
// Run on its own with `node tests/fixtures-g4-docs-dev.mjs`, or through `node tests/fixtures.mjs`.
// Everything is written to tests/fixtures/g4/.
import { createCanvas } from '@napi-rs/canvas';
import { zipSync, gzipSync, strToU8 } from 'fflate';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile, readFile, cp } from 'node:fs/promises';
import path from 'node:path';

const dir = 'tests/fixtures/g4';
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const out = (name, data) => writeFile(path.join(dir, name), data);

// Deterministic bytes, so hashes and hex dumps can be checked against Node.
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randomBytes(length, seed) {
  const next = prng(seed);
  const bytes = Buffer.alloc(length);
  for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(next() * 256);
  return bytes;
}

// ---------------------------------------------------------------------------------------------
// Word document, shaped like what Word itself writes: split runs, run and paragraph properties,
// localized style ids, real numbering, a table with properties, links, tracked changes, a footnote,
// a text box stored twice (Choice and Fallback) and every kind of document property.
// ---------------------------------------------------------------------------------------------
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (inner, pPr = '') => `<w:p w:rsidR="00A12B3C" w:rsidRDefault="00A12B3C">${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
const styled = (style, text) => para(run(text), `<w:pStyle w:val="${style}"/>`);
const listItem = (numId, level, text) => para(run(text), `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${numId}"/></w:numPr>`);
const cell = (inner, tcPr = '<w:tcW w:w="3000" w:type="dxa"/>') => `<w:tc><w:tcPr>${tcPr}</w:tcPr>${inner}</w:tc>`;
const textBox = '<w:txbxContent><w:p><w:r><w:t>Text box content</w:t></w:r></w:p></w:txbxContent>';

const documentXml = `${xmlHead}<w:document ${W}><w:body>
${styled('Title', 'Quarterly Report – Q3')}
${para(`<w:bookmarkStart w:id="0" w:name="intro"/>${run('Introduction')}<w:bookmarkEnd w:id="0"/>`, '<w:pStyle w:val="berschrift1"/>')}
${para(`${run('This is the first paragraph with ')}${run('bold', '<w:b/><w:bCs/>')}${run(', ')}${run('italic', '<w:i/>')}${run(' and split ru')}<w:proofErr w:type="spellStart"/>${run('ns')}<w:proofErr w:type="spellEnd"/>${run('.')}`, '<w:tabs><w:tab w:val="left" w:pos="2880"/></w:tabs><w:spacing w:after="120"/>')}
${para('<w:r><w:t>Name:</w:t><w:tab/><w:t>Asha</w:t><w:br/><w:t>Second line</w:t></w:r>')}
${para(run('తెలుగు పాఠ్యం, 中文文本, café “smart quotes” &amp; ampersand &lt;tag&gt; 😀 naïve Ω'))}
${para(`${run('Visit ')}<w:hyperlink r:id="rId5" w:history="1">${run('the OhMyFiles site', '<w:rStyle w:val="Hyperlink"/>')}</w:hyperlink>${run(' or jump to ')}<w:hyperlink w:anchor="intro">${run('the intro')}</w:hyperlink>${run('.')}`)}
${para(`${run('Field link: ')}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "https://example.org/field?a=1&amp;b=2" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run('field target')}<w:r><w:fldChar w:fldCharType="end"/></w:r>${run(' done.')}`)}
${styled('Heading2', 'Lists')}
${listItem(1, 0, 'First bullet')}
${listItem(1, 1, 'Nested bullet')}
${listItem(1, 0, 'Second bullet')}
${listItem(2, 0, 'Step one')}
${listItem(2, 0, 'Step two')}
${listItem(2, 1, 'Sub step')}
${listItem(2, 0, 'Step three')}
${styled('Heading2', 'Table')}
<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/><w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>
<w:tr><w:trPr><w:tblHeader/></w:trPr>${cell(para(run('Item', '<w:b/>')))}${cell(para(run('Qty', '<w:b/>')))}${cell(para(run('Notes', '<w:b/>')))}</w:tr>
<w:tr>${cell(para(run('Widget | A')))}${cell(para(run('00042')))}${cell(para(run('Line one')) + para(run('Line two')))}</w:tr>
<w:tr>${cell(para(run('Gadget é')))}${cell(para(run('7')))}${cell('<w:p/>')}</w:tr>
</w:tbl>
${para(run('Paragraph after the table.'))}
${styled('Heading3', 'Deep heading')}
${para(`${run('Kept text. ')}<w:ins w:id="11" w:author="Asha Rao" w:date="2026-03-04T10:00:00Z">${run('Inserted text.')}</w:ins><w:del w:id="12" w:author="Asha Rao" w:date="2026-03-04T10:01:00Z"><w:r><w:delText xml:space="preserve"> Deleted text.</w:delText></w:r></w:del>${run(' With a note')}<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="2"/></w:r>${run('.')}`)}
${para(`<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline><a:graphic><a:graphicData><wps:wsp><wps:txbx>${textBox}</wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape><v:textbox>${textBox}</v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`)}
${para(run('Reviewed by the team.') + '<w:commentRangeStart w:id="0"/><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>
</w:body></w:document>`;

const stylesXml = `${xmlHead}<w:styles ${W}>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/></w:style>
</w:styles>`;
const level = (ilvl, fmt, text) => `<w:lvl w:ilvl="${ilvl}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/></w:lvl>`;
const numberingXml = `${xmlHead}<w:numbering ${W}>
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, 'bullet', '•')}${level(1, 'bullet', 'o')}</w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, 'decimal', '%1.')}${level(1, 'lowerLetter', '%2.')}</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;
const footnotesXml = `${xmlHead}<w:footnotes ${W}><w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r>${run(' This is the footnote text.')}</w:p></w:footnote></w:footnotes>`;
const commentsXml = `${xmlHead}<w:comments ${W}><w:comment w:id="0" w:author="Asha Rao" w:date="2026-03-04T10:05:00Z" w:initials="AR"><w:p>${run('Please double check the totals.')}</w:p></w:comment></w:comments>`;
const coreXml = `${xmlHead}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Quarterly Report &amp; Plan</dc:title><dc:subject>Internal finance</dc:subject><dc:creator>Asha Rao</dc:creator><cp:keywords>secret, budget, Q3</cp:keywords><dc:description>Draft for the board</dc:description><cp:lastModifiedBy>Ravi Kümar</cp:lastModifiedBy><cp:revision>17</cp:revision><dcterms:created xsi:type="dcterms:W3CDTF">2026-01-15T08:30:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-03-04T10:06:00Z</dcterms:modified></cp:coreProperties>`;
const appXml = `${xmlHead}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Template>Confidential-Template.dotm</Template><TotalTime>412</TotalTime><Pages>3</Pages><Words>512</Words><Application>Microsoft Office Word</Application><Company>Acme Holdings Pvt Ltd</Company><Manager>Meera Nair</Manager><TitlesOfParts><vt:vector size="1" baseType="lpstr"><vt:lpstr>Quarterly Report</vt:lpstr></vt:vector></TitlesOfParts><AppVersion>16.0000</AppVersion></Properties>`;
const customXml = `${xmlHead}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="Client"><vt:lpwstr>Globex Secret Client</vt:lpwstr></property><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="3" name="Case number"><vt:i4>90210</vt:i4></property></Properties>`;
const docxParts = {
  '[Content_Types].xml': strToU8(`${xmlHead}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/><Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>`),
  '_rels/.rels': strToU8(`${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail" Target="docProps/thumbnail.jpeg"/></Relationships>`),
  'word/document.xml': strToU8(documentXml),
  'word/_rels/document.xml.rels': strToU8(`${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://ohmyfiles.com/pdf/merge?x=1&amp;y=2" TargetMode="External"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/></Relationships>`),
  'word/styles.xml': strToU8(stylesXml),
  'word/numbering.xml': strToU8(numberingXml),
  'word/footnotes.xml': strToU8(footnotesXml),
  'word/comments.xml': strToU8(commentsXml),
  'customXml/item1.xml': strToU8(`${xmlHead}<b:Sources xmlns:b="http://schemas.openxmlformats.org/officeDocument/2006/bibliography"><b:Source><b:Author>Hidden Custom Xml Author</b:Author></b:Source></b:Sources>`),
  'customXml/itemProps1.xml': strToU8(`${xmlHead}<ds:datastoreItem ds:itemID="{11111111-2222-3333-4444-555555555555}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"/>`),
  'customXml/_rels/item1.xml.rels': strToU8(`${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/></Relationships>`),
  'docProps/core.xml': strToU8(coreXml),
  'docProps/app.xml': strToU8(appXml),
  'docProps/custom.xml': strToU8(customXml),
  'docProps/thumbnail.jpeg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]),
};
await out('rich.docx', zipSync(docxParts));
await out('报告-résumé.docx', zipSync(docxParts));

// ---------------------------------------------------------------------------------------------
// Workbook: three sheets whose part names are NOT in workbook order, shared strings (plain, rich
// and with phonetic text), numbers, formulas with cached results, dates, times, booleans, errors,
// cells that need CSV quoting, formula-injection strings, a hidden sheet, an external link and
// an absolute path that reveals a user name.
// ---------------------------------------------------------------------------------------------
const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const shared = ['Region', 'Units', 'Price', 'Total', 'Shipped', 'North', 'South, "East" & West', 'Multi\nline', '00123', '=HYPERLINK("http://evil.example","click")', '+SUM(1,1)', '-2+3', '@cmd', 'Montréal 東京 తెలుగు', 'Paid', 'When', 'Ratio', 'Flag', 'Status', 'Note', 'only on hidden sheet'];
const si = shared.map(s => `<si><t xml:space="preserve">${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`);
si.push('<si><r><rPr><b/></rPr><t>Rich </t></r><r><t xml:space="preserve">text cell</t></r></si>'); // 21
si.push('<si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></si>'); // 22
const sv = text => `t="s"><v>${shared.indexOf(text)}</v></c>`;
const sheetSales = `${xmlHead}<worksheet ${S}><dimension ref="A1:AB7"/><sheetData>
<row r="1"><c r="A1" ${sv('Region')}<c r="B1" ${sv('Units')}<c r="C1" ${sv('Price')}<c r="D1" ${sv('Total')}<c r="E1" ${sv('Shipped')}<c r="F1" ${sv('When')}<c r="G1" ${sv('Ratio')}<c r="H1" ${sv('Flag')}<c r="I1" ${sv('Status')}<c r="J1" ${sv('Note')}</row>
<row r="2"><c r="A2" ${sv('North')}<c r="B2"><v>120</v></c><c r="C2" s="3"><v>19.989999999999998</v></c><c r="D2" s="3"><f>B2*C2</f><v>2398.7999999999997</v></c><c r="E2" s="1"><v>45731</v></c><c r="F2" s="2"><v>45731.604166666664</v></c><c r="G2" s="4"><v>0.25</v></c><c r="H2" t="b"><v>1</v></c><c r="I2" ${sv('Paid')}<c r="J2" ${sv('00123')}</row>
<row r="3"><c r="A3" ${sv('South, "East" & West')}<c r="B3"><v>-42.5</v></c><c r="C3" s="3"><v>0.1</v></c><c r="D3" s="3"><f>B3*C3</f><v>-4.25</v></c><c r="E3" s="1"><v>36526</v></c><c r="F3" s="5"><v>0.75</v></c><c r="G3" s="4"><v>1.0000000000000001E-2</v></c><c r="H3" t="b"><v>0</v></c><c r="I3" t="e"><f>1/0</f><v>#DIV/0!</v></c><c r="J3" ${sv('Multi\nline')}</row>
<row r="4"><c r="A4" ${sv('Montréal 東京 తెలుగు')}<c r="B4"><v>12345678901234</v></c><c r="D4" t="str"><f>A2&amp;"-x"</f><v>North-x</v></c><c r="E4" s="1"><v>59</v></c><c r="J4" ${sv('=HYPERLINK("http://evil.example","click")')}</row>
<row r="5"><c r="A5" t="s"><v>21</v></c><c r="B5" t="s"><v>22</v></c><c r="C5" t="inlineStr"><is><t>inline text</t></is></c><c r="J5" ${sv('+SUM(1,1)')}</row>
<row r="6"><c r="A6" ${sv('-2+3')}<c r="B6" ${sv('@cmd')}<c r="C6" s="3"/><c r="D6" t="d" s="1"><v>2026-02-28T00:00:00Z</v></c></row>
<row r="7"><c r="D7"><f>SUM(B2:B4)</f><v>12345678901311.5</v></c><c r="AB7"><v>7</v></c></row>
</sheetData><mergeCells count="1"><mergeCell ref="A9:C9"/></mergeCells></worksheet>`;
const sheetUnicode = `${xmlHead}<worksheet ${S}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Ville</t></is></c><c r="B1" t="inlineStr"><is><t>Population</t></is></c></row><row r="2"><c r="A2" ${sv('Montréal 東京 తెలుగు')}<c r="B2"><v>1780000</v></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>after a blank row</t></is></c></row></sheetData></worksheet>`;
const sheetHidden = `${xmlHead}<worksheet ${S}><sheetData><row r="1"><c r="A1" ${sv('only on hidden sheet')}</row></sheetData></worksheet>`;
const xlsxParts = {
  '[Content_Types].xml': strToU8(`${xmlHead}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`),
  '_rels/.rels': strToU8(`${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`),
  // Workbook order is Sales, Données 数据, Hidden. The parts are sheet3, sheet1, sheet2 on purpose.
  'xl/workbook.xml': strToU8(`${xmlHead}<workbook ${S} xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"><fileVersion appName="xl" lastEdited="7"/><workbookPr/><mc:AlternateContent><mc:Choice Requires="x15"><x15ac:absPath url="C:\\Users\\asha.rao\\Documents\\Finance\\"/></mc:Choice></mc:AlternateContent><sheets><sheet name="Sales" sheetId="1" r:id="rId3"/><sheet name="Données 数据" sheetId="5" r:id="rId1"/><sheet name="Hidden" sheetId="6" state="hidden" r:id="rId2"/></sheets><externalReferences><externalReference r:id="rId6"/></externalReferences><definedNames><definedName name="TaxRate">Sales!$G$2</definedName></definedNames></workbook>`),
  'xl/_rels/workbook.xml.rels': strToU8(`${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink1.xml"/></Relationships>`),
  'xl/worksheets/sheet3.xml': strToU8(sheetSales),
  'xl/worksheets/sheet1.xml': strToU8(sheetUnicode),
  'xl/worksheets/sheet2.xml': strToU8(sheetHidden),
  // cellXfs: 0 general, 1 date (built-in 14), 2 custom date and time, 3 two decimals, 4 percent, 5 time (built-in 20).
  'xl/styles.xml': strToU8(`${xmlHead}<styleSheet ${S}><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="20" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`),
  'xl/sharedStrings.xml': strToU8(`${xmlHead}<sst ${S} count="${si.length}" uniqueCount="${si.length}">${si.join('')}</sst>`),
  'xl/externalLinks/externalLink1.xml': strToU8(`${xmlHead}<externalLink ${S}><externalBook r:id="rId1"/></externalLink>`),
  'xl/externalLinks/_rels/externalLink1.xml.rels': strToU8(`${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="file:///C:/Users/asha.rao/Budget.xlsx" TargetMode="External"/></Relationships>`),
  'docProps/core.xml': strToU8(`${xmlHead}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>Asha Rao</dc:creator><cp:lastModifiedBy>Ravi Kümar</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">2026-02-01T09:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-03-05T11:00:00Z</dcterms:modified></cp:coreProperties>`),
  'docProps/app.xml': strToU8(`${xmlHead}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application><Company>Acme Holdings Pvt Ltd</Company><AppVersion>16.0300</AppVersion></Properties>`),
};
await out('rich.xlsx', zipSync(xlsxParts));
// A real ZIP that is not an Office document, with an Office extension.
await out('not-a-document.docx', zipSync({ 'readme.txt': strToU8('This ZIP has no Word parts.') }));
await out('not-a-workbook.xlsx', zipSync({ 'readme.txt': strToU8('This ZIP has no workbook.') }));

// ---------------------------------------------------------------------------------------------
// Delimited text.
// ---------------------------------------------------------------------------------------------
const csvRows = [
  ['id', 'name', 'city', 'amount', 'joined', 'note'],
  ['00123', 'Alice', 'Montréal', '-42.50', '2026-03-01', 'hello, world'],
  ['00200', 'Bob', '東京', '1e5', '03/04/2026', 'said "hi" twice'],
  ['00201', 'Chandra', 'హైదరాబాద్', '12345678901234567890', '', 'two\nlines'],
  ['00300', 'alice cooper', 'Paris', '+7', '1-2', '=SUM(A1:A2)'],
  ['00301', 'Dee', '', '0.10', '2026-12-31', '@handle'],
  ['00302', 'Eve', 'Paris', '007', 'March 5', '  padded  '],
];
const delimited = (rows, d) => rows.map(r => r.map(c => (c.includes(d) || /["\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(d)).join('\r\n') + '\r\n';
await out('data.csv', delimited(csvRows, ','));
await out('data.tsv', delimited(csvRows, '\t'));
await out('data-semicolon.csv', delimited(csvRows.map(r => r.map(c => c.replace('-42.50', '-42,50'))), ';'));
await out('data-bom.csv', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(delimited(csvRows, ','))]));
await out('data-latin1.csv', Buffer.from('name,city\r\nJos\xe9,M\xe1laga\r\nZo\xeb,K\xf6ln\r\n', 'latin1'));
await out('data-utf16.csv', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('name,city\r\nJosé,東京\r\n', 'utf16le')]));
await writeFile(path.join(dir, 'csv-rows.json'), JSON.stringify(csvRows));

// ---------------------------------------------------------------------------------------------
// Text for search and compare.
// ---------------------------------------------------------------------------------------------
{
  const next = prng(42);
  const levels = ['INFO', 'INFO', 'INFO', 'DEBUG', 'WARN', 'ERROR', 'error'];
  const lines = [];
  const counts = { ERROR: 0, error: 0, ip10: 0, unicode: 0 };
  for (let i = 0; i < 60000; i += 1) {
    const lvl = levels[Math.floor(next() * levels.length)];
    const ip = `${Math.floor(next() * 3) === 0 ? 10 : 192}.${Math.floor(next() * 256)}.${Math.floor(next() * 256)}.${Math.floor(next() * 256)}`;
    let line = `2026-03-${String(1 + (i % 28)).padStart(2, '0')}T12:${String(i % 60).padStart(2, '0')}:00Z ${lvl} request ${i} from ${ip} took ${Math.floor(next() * 900)}ms`;
    if (i % 7919 === 0) { line += ' ユーザー café'; counts.unicode += 1; }
    if (lvl === 'ERROR') counts.ERROR += 1;
    if (lvl === 'error') counts.error += 1;
    if (ip.startsWith('10.')) counts.ip10 += 1;
    lines.push(line);
  }
  lines[31337] = 'NEEDLE-7f3a: the only line with this token, price (USD) $4.50 [ok]';
  await out('big.log', lines.join('\n') + '\n');
  await writeFile(path.join(dir, 'big-log-counts.json'), JSON.stringify({ ...counts, lines: lines.length }));
  await out('crlf.log', 'first line\r\nERROR second line\r\nthird line\r\n');
  await out('latin1.txt', Buffer.from('caf\xe9 ERROR one\nplain line\nna\xefve error two\n', 'latin1'));
  await out('utf16.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('alpha\r\nERROR ünïcode 東京\r\nomega\r\n', 'utf16le')]));
}
await out('diff-a.txt', ['title', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'same 1', 'same 2', 'dup', 'dup', 'zeta', 'end'].join('\n') + '\n');
await out('diff-b.txt', ['title', 'alpha', 'BETA', 'gamma', 'epsilon', 'same 1', 'same 2', 'dup', 'inserted ü', 'zeta', 'eta', 'end'].join('\n') + '\n');
await out('diff-a-crlf.txt', ['title', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'same 1', 'same 2', 'dup', 'dup', 'zeta', 'end'].join('\r\n') + '\r\n');

// ---------------------------------------------------------------------------------------------
// Binary files for hashing, hex and base64.
// ---------------------------------------------------------------------------------------------
await out('random-300k.bin', randomBytes(300000, 7));
await out('all-bytes.bin', Buffer.from(Array.from({ length: 256 }, (_, i) => i)));
await out('one-byte.bin', Buffer.from([0x41]));
await out('NOEXTENSION', randomBytes(1000, 9));
await out('random-300k.b64', randomBytes(300000, 7).toString('base64').replace(/.{76}/g, '$&\r\n'));
await out('urlsafe.b64.txt', randomBytes(3001, 11).toString('base64url'));
await out('datauri.txt', 'data:application/octet-stream;base64,' + randomBytes(64, 12).toString('base64'));
await out('bad.b64', 'SGVsbG8gd29ybGQ*!!not base64');

// ---------------------------------------------------------------------------------------------
// Archives. One tree, packed as ZIP (fflate and the system zip), TAR (pax, GNU and ustar), GZ, TGZ.
// ---------------------------------------------------------------------------------------------
const longDir = 'a-very-long-directory-name-that-keeps-going/and-going-with-more-nested-levels/until-the-path-is-well-over-one-hundred-characters';
const tree = {
  'readme.txt': Buffer.from('Top level readme.\n'),
  'docs/guide.md': Buffer.from('# Guide\n\nNested one level.\n'),
  'docs/deep/er/notes.txt': Buffer.from('Nested three levels.\n'),
  'docs/deep/readme.txt': Buffer.from('Same base name as the top level file.\n'),
  'données/résumé – 履歴書.txt': Buffer.from('Non-ASCII name, UTF-8 content: తెలుగు\n'),
  'తెలుగు/పత్రం.txt': Buffer.from('Telugu folder and file name.\n'),
  'bin/data.bin': randomBytes(200000, 3),
  'bin/pixel.png': createPng(),
  'empty.txt': Buffer.alloc(0),
  [`${longDir}/long-path-file.txt`]: Buffer.from('A path longer than 100 characters.\n'),
  'scripts/run.bat': Buffer.from('@echo off\r\n'),
};
function createPng() {
  const canvas = createCanvas(8, 8);
  const context = canvas.getContext('2d');
  context.fillStyle = '#7439a7';
  context.fillRect(0, 0, 8, 8);
  return canvas.toBuffer('image/png');
}
await writeFile(path.join(dir, 'tree.json'), JSON.stringify(Object.fromEntries(Object.entries(tree).map(([name, data]) => [name, { size: data.length, sha256: createHash('sha256').update(data).digest('hex') }]))));
const treeDir = path.join(dir, 'tree-src');
for (const [name, data] of Object.entries(tree)) {
  await mkdir(path.dirname(path.join(treeDir, name)), { recursive: true });
  await writeFile(path.join(treeDir, name), data);
}
await mkdir(path.join(treeDir, 'empty-folder'), { recursive: true });
await out('tree.zip', zipSync({ ...Object.fromEntries(Object.entries(tree).map(([k, v]) => [k, new Uint8Array(v)])), 'empty-folder/': new Uint8Array(0) }));
const env = { ...process.env, COPYFILE_DISABLE: '1', LC_ALL: 'en_US.UTF-8' };
const names = ['readme.txt', 'docs', 'données', 'తెలుగు', 'bin', 'empty.txt', 'a-very-long-directory-name-that-keeps-going', 'scripts', 'empty-folder'];
execFileSync('zip', ['-q', '-r', path.resolve(dir, 'tree-system.zip'), ...names], { cwd: treeDir, env });
execFileSync('tar', ['--format', 'pax', '-cf', path.resolve(dir, 'tree.tar'), ...names], { cwd: treeDir, env });
execFileSync('tar', ['--format', process.platform === 'darwin' ? 'gnutar' : 'gnu', '-cf', path.resolve(dir, 'tree-gnu.tar'), ...names], { cwd: treeDir, env });
execFileSync('tar', ['--format', 'ustar', '-cf', path.resolve(dir, 'tree-ustar.tar'), 'readme.txt', 'docs', 'bin', 'empty.txt', 'a-very-long-directory-name-that-keeps-going'], { cwd: treeDir, env });
execFileSync('tar', ['--format', 'pax', '-czf', path.resolve(dir, 'tree.tgz'), ...names], { cwd: treeDir, env });
await cp(path.join(dir, 'tree.tgz'), path.join(dir, 'tree.tar.gz'));
await cp(path.join(dir, 'tree.tgz'), path.join(dir, 'tree-wrong-extension.zip'));
await out('notes.txt.gz', gzipSync(strToU8('A single gzipped text file.\nSecond line with unicode: 東京\n'), { filename: 'notes.txt' }));
await out('renamed.gz', gzipSync(strToU8('The gzip header still knows my real name.\n'), { filename: 'original-name.csv' }));
execFileSync('zip', ['-q', '-P', 'secret', path.resolve(dir, 'encrypted.zip'), 'readme.txt', 'docs/guide.md'], { cwd: treeDir, env });
await rm(treeDir, { recursive: true, force: true });

// Unsafe and hostile archives.
function tarHeader(name, size, type = '0') {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, 'utf8');
  header.write('0000644\0', 100); header.write('0000000\0', 108); header.write('0000000\0', 116);
  header.write(size.toString(8).padStart(11, '0') + '\0', 124);
  header.write('00000000000\0', 136);
  header.write('        ', 148);
  header.write(type, 156);
  header.write('ustar\0' + '00', 257);
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return header;
}
function tarOf(entries) {
  const parts = [];
  for (const [name, data] of entries) {
    parts.push(tarHeader(name, data.length), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}
await out('evil.tar', tarOf([['ok.txt', Buffer.from('fine\n')], ['../../escape.txt', Buffer.from('escaped\n')]]));
await out('evil.tgz', gzipSync(tarOf([['../../escape.txt', Buffer.from('escaped\n')]])));
await out('evil-absolute.zip', zipSync({ '/etc/passwd-fixture': strToU8('absolute path') }));
await out('evil-backslash.zip', zipSync({ '..\\..\\windows.txt': strToU8('backslash traversal') }));
await out('bomb.zip', zipSync({ 'zeros.bin': new Uint8Array(30 * 1024 * 1024) }, { level: 9 }));
await out('bomb.gz', gzipSync(new Uint8Array(30 * 1024 * 1024), { level: 9 }));
await out('bomb.tgz', gzipSync(tarOf([['zeros.bin', Buffer.alloc(30 * 1024 * 1024)]]), { level: 9 }));
// Small but very compressible: harmless, must still extract.
await out('compressible.zip', zipSync({ 'zeros-1mb.bin': new Uint8Array(1024 * 1024) }, { level: 9 }));
await out('many.zip', zipSync(Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`f/${i}.txt`, strToU8(String(i))])), { level: 0 }));
await out('truncated.tgz', (await readFile(path.join(dir, 'tree.tgz'))).subarray(0, 4000));
await out('truncated.zip', (await readFile(path.join(dir, 'tree.zip'))).subarray(0, 5000));
await out('seven.7z', Buffer.concat([Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]), randomBytes(200, 5)]));
await out('text-pretending.zip', 'This is plain text, not an archive.\n');

// ---------------------------------------------------------------------------------------------
// Real files of several formats for signature detection, plus wrong extensions.
// ---------------------------------------------------------------------------------------------
const sig = path.join(dir, 'sig');
await mkdir(sig, { recursive: true });
{
  const canvas = createCanvas(16, 16);
  const context = canvas.getContext('2d');
  context.fillStyle = '#a5c859';
  context.fillRect(0, 0, 16, 16);
  await writeFile(path.join(sig, 'image.png'), canvas.toBuffer('image/png'));
  await writeFile(path.join(sig, 'image.jpg'), canvas.toBuffer('image/jpeg'));
  await writeFile(path.join(sig, 'image.webp'), canvas.toBuffer('image/webp'));
  await writeFile(path.join(sig, 'photo-really-png.jpg'), canvas.toBuffer('image/png'));
}
const ff = args => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args]);
ff(['-f', 'lavfi', '-i', 'testsrc=size=32x32:rate=5', '-t', '1', '-y', path.join(sig, 'anim.gif')]);
ff(['-f', 'lavfi', '-i', 'testsrc=size=32x32:rate=1', '-frames:v', '1', '-y', path.join(sig, 'image.bmp')]);
ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-y', path.join(sig, 'tone.mp3')]);
ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-y', path.join(sig, 'tone.wav')]);
ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libopus', '-y', path.join(sig, 'tone.ogg')]);
ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'flac', '-y', path.join(sig, 'tone.flac')]);
ff(['-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=5', '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', path.join(sig, 'clip.mp4')]);
ff(['-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=5', '-t', '1', '-c:v', 'libvpx', '-y', path.join(sig, 'clip.webm')]);
await cp(path.join(dir, 'rich.docx'), path.join(sig, 'letter.docx'));
await cp(path.join(dir, 'rich.xlsx'), path.join(sig, 'book.xlsx'));
await cp(path.join(dir, 'tree.zip'), path.join(sig, 'plain.zip'));
await cp(path.join(dir, 'tree.tar'), path.join(sig, 'bundle.tar'));
await cp(path.join(dir, 'tree.tgz'), path.join(sig, 'bundle.tgz'));
await cp(path.join(dir, 'seven.7z'), path.join(sig, 'packed.7z'));
await cp('tests/fixtures/one.pdf', path.join(sig, 'doc.pdf'));
await cp('tests/fixtures/one.pdf', path.join(sig, 'invoice-really-pdf.txt'));
await cp(path.join(dir, 'rich.docx'), path.join(sig, 'report-really-docx.pdf'));
await writeFile(path.join(sig, 'setup-really-exe.pdf'), Buffer.concat([Buffer.from('MZ\x90\0\x03\0\0\0\x04\0\0\0\xff\xff\0\0', 'latin1'), Buffer.alloc(48), Buffer.from('This program cannot be run in DOS mode.')]));
await writeFile(path.join(sig, 'vector.svg'), '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>\n');
await writeFile(path.join(sig, 'data.json'), '[{"name": "Asha", "n": 1}]\n');
await writeFile(path.join(sig, 'page.html'), '<!DOCTYPE html>\n<html><head><title>x</title></head><body>hi</body></html>\n');
await writeFile(path.join(sig, 'notes.txt'), 'Just some notes, in UTF-8: తెలుగు.\n');
await writeFile(path.join(sig, 'README'), 'A text file without any extension.\n');
await writeFile(path.join(sig, 'mystery.dat'), Buffer.concat([Buffer.from([0x00, 0x01, 0x02, 0xfe, 0xff, 0x80, 0x81]), randomBytes(100, 21)]));
await writeFile(path.join(sig, 'db.sqlite'), Buffer.concat([Buffer.from('SQLite format 3\0', 'latin1'), Buffer.alloc(84)]));

console.log('Generated the g4-docs-dev fixtures in tests/fixtures/g4.');
