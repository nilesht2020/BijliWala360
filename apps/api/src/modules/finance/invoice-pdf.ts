import { stateNameOf } from '@bijliwala/contracts';
import { MARGIN, SimplePdf } from '../../core/pdf/simple-pdf';
import { rupees } from '../quotations/quotation-pdf';
import type { InvoiceDoc } from './schemas';

const TOP = 841.89;

/** GST tax invoice (FR-INVC-03): GSTINs, SAC codes, place of supply and the tax split. */
export function renderInvoicePdf(inv: InvoiceDoc, jobNo: string): Buffer {
  const pdf = new SimplePdf(`${inv.invoiceNo ?? 'Draft invoice'} · ${inv.seller.legalName}`);
  pdf.fillRect(0, TOP - 92, 595.28, 92, 0.12);
  pdf.text(MARGIN, TOP - 44, inv.status === 'DRAFT' ? 'DRAFT INVOICE' : 'TAX INVOICE', 22, 'bold', 1);
  pdf.text(
    MARGIN,
    TOP - 64,
    `${inv.invoiceNo ?? 'Not issued'}${inv.issueDate ? `  ·  ${inv.issueDate}` : ''}`,
    10,
    'regular',
    0.85,
  );
  pdf.textRight(595.28 - MARGIN, TOP - 40, inv.seller.legalName, 11, 'bold');
  pdf.text(595.28 - MARGIN - 220, TOP - 56, inv.seller.address.slice(0, 60), 8.5, 'regular', 0.85);
  if (inv.seller.gstin)
    pdf.text(595.28 - MARGIN - 220, TOP - 68, `GSTIN ${inv.seller.gstin}`, 8.5, 'regular', 0.85);
  pdf.y = TOP - 92 - 18;

  pdf.keyValues([
    ['Bill to', `${inv.buyer.legalName}${inv.buyer.gstin ? ` (GSTIN ${inv.buyer.gstin})` : ''}`],
    ['Address', inv.buyer.address],
    ['Place of supply', `${stateNameOf(inv.placeOfSupply) ?? ''} (${inv.placeOfSupply})`],
    ['Job', jobNo],
    ...(inv.period
      ? ([['Period', `${inv.period.from} to ${inv.period.to}`]] as Array<[string, string]>)
      : []),
    ...(inv.milestoneRef ? ([['Milestone', inv.milestoneRef]] as Array<[string, string]>) : []),
    ...(inv.dueDate ? ([['Due date', inv.dueDate]] as Array<[string, string]>) : []),
  ]);

  pdf.heading('Services');
  pdf.table(
    [
      { header: '#', width: 22 },
      { header: 'Description', width: 190 },
      { header: 'SAC', width: 46 },
      { header: 'Qty', width: 50, align: 'right' },
      { header: 'Rate', width: 70, align: 'right' },
      { header: 'Taxable', width: 80, align: 'right' },
    ],
    inv.lines.map((l, i) => [
      String(i + 1),
      l.description,
      l.sacCode,
      `${l.quantity} ${l.unit}`,
      rupees(l.ratePaise),
      rupees(l.amountPaise),
    ]),
  );

  const right = MARGIN + pdf.width;
  const cgst = inv.lines.reduce((a, l) => a + l.cgstPaise, 0);
  const sgst = inv.lines.reduce((a, l) => a + l.sgstPaise, 0);
  const igst = inv.lines.reduce((a, l) => a + l.igstPaise, 0);
  const rows: Array<[string, number, boolean?]> = [['Taxable value', inv.subtotalPaise]];
  if (inv.supplyType === 'INTRA') rows.push(['CGST', cgst], ['SGST', sgst]);
  else rows.push(['IGST', igst]);
  if (inv.roundOffPaise) rows.push(['Round off', inv.roundOffPaise]);
  rows.push(['Total', inv.totalPaise, true]);
  if (inv.creditedPaise) rows.push(['Credit notes', -inv.creditedPaise]);
  if (inv.paidPaise) rows.push(['Received', -inv.paidPaise]);
  if (inv.status !== 'DRAFT') rows.push(['Balance due', inv.balancePaise, true]);
  pdf.gap(8);
  for (const [label, amount, strong] of rows) {
    pdf.ensure(16);
    const font = strong ? 'bold' : 'regular';
    pdf.textRight(right - 110, pdf.y - 10, label, strong ? 11 : 9.5, font);
    pdf.textRight(
      right,
      pdf.y - 10,
      amount < 0 ? `- ${rupees(-amount)}` : rupees(amount),
      strong ? 11 : 9.5,
      font,
    );
    pdf.y -= strong ? 18 : 14;
  }
  if (inv.notes) {
    pdf.heading('Notes');
    pdf.paragraph(inv.notes, 9);
  }
  pdf.gap(14);
  pdf.paragraph(
    'This is a computer-generated invoice. Pay online or record a bank transfer in the company portal.',
    8,
  );
  return pdf.toBuffer();
}
