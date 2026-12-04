import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  formatBookingMonthLabel,
  formatBookingQuantity,
  sumBookingsByUnit,
  type AggregatedMonthBookingRow,
} from '@/lib/payroll/aggregate-month-bookings';
import { loadTenantLogoBytes, type TenantLogoBytes } from '@/lib/schedule/pdf';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const ROW_H = 18;
const HEADER_H = 22;
const LOGO_MAX_W = 96;
const LOGO_MAX_H = 48;

async function embedTenantLogo(
  pdfDoc: PDFDocument,
  logo?: TenantLogoBytes | null,
): Promise<PDFImage | null> {
  if (!logo?.bytes?.length) return null;
  const ct = logo.contentType.toLowerCase();
  try {
    if (ct.includes('png')) return await pdfDoc.embedPng(logo.bytes);
    if (ct.includes('jpeg') || ct.includes('jpg')) return await pdfDoc.embedJpg(logo.bytes);
  } catch {
    return null;
  }
  return null;
}

function truncate(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = text.replace(/\s+/g, ' ').trim() || '—';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let s = clean;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, size) > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function drawPageHeader(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  tenantName: string,
  employeeName: string,
  month: string,
  logoImage: PDFImage | null,
) {
  const { width, height } = page.getSize();
  let y = height - MARGIN;

  page.drawText('Lohnbuchungen', { x: MARGIN, y, size: 16, font: fonts.bold });
  if (logoImage) {
    const scale = Math.min(LOGO_MAX_W / logoImage.width, LOGO_MAX_H / logoImage.height);
    const logoW = logoImage.width * scale;
    const logoH = logoImage.height * scale;
    page.drawImage(logoImage, {
      x: width - MARGIN - logoW,
      y: y - logoH + 4,
      width: logoW,
      height: logoH,
    });
  }
  y -= 22;
  page.drawText(tenantName, { x: MARGIN, y, size: 10, font: fonts.regular });
  y -= 16;
  page.drawText(`Mitarbeiter: ${employeeName}`, { x: MARGIN, y, size: 11, font: fonts.bold });
  y -= 16;
  page.drawText(`Monat: ${formatBookingMonthLabel(month)}`, { x: MARGIN, y, size: 10, font: fonts.regular });
  return y - 20;
}

function drawTableHeader(page: PDFPage, fonts: { bold: PDFFont }, y: number) {
  const colCode = MARGIN;
  const colLabel = MARGIN + 72;
  const colSum = PAGE_WIDTH - MARGIN - 80;
  const headerBottom = y - HEADER_H + 6;
  page.drawRectangle({
    x: MARGIN,
    y: headerBottom,
    width: PAGE_WIDTH - 2 * MARGIN,
    height: HEADER_H,
    color: rgb(0.9, 0.94, 0.88),
  });
  page.drawText('Code', { x: colCode + 4, y: headerBottom + 6, size: 9, font: fonts.bold });
  page.drawText('Bezeichnung', { x: colLabel, y: headerBottom + 6, size: 9, font: fonts.bold });
  page.drawText('Summe', { x: colSum, y: headerBottom + 6, size: 9, font: fonts.bold });
  return headerBottom - 4;
}

export async function buildBookingsMonthPdf(input: {
  tenantName: string;
  logoUrl?: string | null;
  employeeName: string;
  month: string;
  rows: AggregatedMonthBookingRow[];
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fonts = { regular, bold };
  const logo = await loadTenantLogoBytes(input.logoUrl);
  const logoImage = await embedTenantLogo(pdfDoc, logo);

  const labelMaxW = PAGE_WIDTH - MARGIN - 72 - MARGIN - 90;

  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = drawPageHeader(page, fonts, input.tenantName, input.employeeName, input.month, logoImage);
  y = drawTableHeader(page, fonts, y);

  const drawRow = (row: AggregatedMonthBookingRow) => {
    if (y < MARGIN + 60) {
      page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = drawTableHeader(page, fonts, PAGE_HEIGHT - MARGIN - 12);
    }
    const colCode = MARGIN + 4;
    const colLabel = MARGIN + 72;
    const colSum = PAGE_WIDTH - MARGIN - 80;
    page.drawText(row.booking_code, { x: colCode, y: y - ROW_H + 4, size: 9, font: fonts.regular });
    page.drawText(truncate(row.label, fonts.regular, 9, labelMaxW), {
      x: colLabel,
      y: y - ROW_H + 4,
      size: 9,
      font: fonts.regular,
    });
    page.drawText(formatBookingQuantity(row.total, row.unit), {
      x: colSum,
      y: y - ROW_H + 4,
      size: 9,
      font: fonts.regular,
    });
    y -= ROW_H;
  };

  if (input.rows.length === 0) {
    page.drawText('Keine Buchungen für diesen Monat.', {
      x: MARGIN,
      y: y - ROW_H + 4,
      size: 9,
      font: fonts.regular,
    });
    y -= ROW_H;
  } else {
    for (const row of input.rows) drawRow(row);
  }

  const unitSums = sumBookingsByUnit(input.rows);
  if (unitSums.length > 0) {
    y -= 8;
    if (y < MARGIN + 40) {
      page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN - 20;
    }
    page.drawText('Gesamt', { x: MARGIN, y: y - 4, size: 10, font: fonts.bold });
    y -= 16;
    for (const { unit, total } of unitSums) {
      page.drawText(formatBookingQuantity(total, unit), {
        x: MARGIN + 8,
        y: y - 4,
        size: 9,
        font: fonts.regular,
      });
      y -= 14;
    }
  }

  return pdfDoc.save();
}