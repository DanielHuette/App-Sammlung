import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { t } from './i18n.svelte';
import { toPdfText, wrapText } from './pdf-text';
import type { ProtocolLine } from './protocol';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 56;
const INK = rgb(0.24, 0.16, 0.09);
const SOFT = rgb(0.44, 0.33, 0.25);
const ACCENT = rgb(0.6, 0.38, 0.23);

interface Style {
  font: 'regular' | 'bold';
  size: number;
  color: ReturnType<typeof rgb>;
  before: number;
  indent: number;
}

const STYLES: Record<ProtocolLine['style'] | 'detail', Style> = {
  title: { font: 'bold', size: 20, color: INK, before: 0, indent: 0 },
  heading: { font: 'bold', size: 13, color: ACCENT, before: 18, indent: 0 },
  item: { font: 'bold', size: 11, color: INK, before: 7, indent: 12 },
  detail: { font: 'regular', size: 9.5, color: SOFT, before: 1, indent: 12 },
  note: { font: 'regular', size: 10.5, color: SOFT, before: 4, indent: 0 },
};

export async function protocolPdf(lines: readonly ProtocolLine[], footer: string): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle(t('proto.pdfTitel'));
  document.setLanguage('de-DE');
  const fonts: Record<Style['font'], PDFFont> = {
    regular: await document.embedFont(StandardFonts.Helvetica),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
  };
  let page: PDFPage = document.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;

  const write = (raw: string, style: Style) => {
    const font = fonts[style.font];
    const width = PAGE.width - 2 * MARGIN - style.indent;
    const rows = wrapText(toPdfText(raw), width, (value) => font.widthOfTextAtSize(value, style.size));
    y -= style.before;
    for (const row of rows) {
      if (y - style.size < MARGIN + 20) {
        page = document.addPage([PAGE.width, PAGE.height]);
        y = PAGE.height - MARGIN;
      }
      y -= style.size * 1.3;
      page.drawText(row, { x: MARGIN + style.indent, y, size: style.size, font, color: style.color });
    }
  };

  for (const line of lines) {
    write(line.style === 'item' ? `• ${line.text}` : line.text, STYLES[line.style]);
    if (line.style === 'item' && line.detail) write(line.detail, STYLES.detail);
  }
  const pages = document.getPages();
  pages.forEach((entry, index) => {
    entry.drawText(toPdfText(`${footer} · ${t('proto.seite', { n: index + 1, gesamt: pages.length })}`), { x: MARGIN, y: MARGIN / 2, size: 8, font: fonts.regular, color: SOFT });
  });
  return document.save();
}
