import { MARGIN, SimplePdf } from '../../core/pdf/simple-pdf';
import { rupees } from '../quotations/quotation-pdf';
import type { WorkOrderDoc } from './work-orders.module';

const UNIT: Record<string, string> = { HOUR: 'hour', DAY: 'day', MONTH: 'month', FIXED: 'job' };

export interface WorkOrderPdfInput {
  wo: WorkOrderDoc;
  companyName: string;
  jobNo: string;
  siteLabel: string;
  supplier: { legalName: string; gstin: string; address: string };
  skillName: (skillId: string) => string;
}

/** Work order document (FR-WO-01, FR-WO-03). Rendered with the shared dependency-free PDF writer. */
export function renderWorkOrderPdf({
  wo,
  companyName,
  jobNo,
  siteLabel,
  supplier,
  skillName,
}: WorkOrderPdfInput): Buffer {
  const pdf = new SimplePdf(`${wo.workOrderNo} v${wo.version} · ${supplier.legalName}`);
  const top = 841.89;

  pdf.fillRect(0, top - 92, 595.28, 92, 0.12);
  pdf.text(MARGIN, top - 44, 'WORK ORDER', 22, 'bold', 1);
  pdf.text(
    MARGIN,
    top - 64,
    `${wo.workOrderNo}  ·  Version ${wo.version}  ·  ${wo.status.replace(/_/g, ' ')}`,
    10,
    'regular',
    0.85,
  );
  pdf.textRight(595.28 - MARGIN, top - 40, supplier.legalName, 11, 'bold');
  pdf.text(595.28 - MARGIN - 220, top - 56, supplier.address.slice(0, 60), 8.5, 'regular', 0.85);
  if (supplier.gstin)
    pdf.text(595.28 - MARGIN - 220, top - 68, `GSTIN ${supplier.gstin}`, 8.5, 'regular', 0.85);
  pdf.y = top - 92 - 18;

  const t = wo.terms;
  pdf.keyValues([
    ['Client', companyName],
    ['Job', jobNo],
    ['Work site', siteLabel],
    ['Contract period', `${t.contractStart} to ${t.contractEnd}`],
    ['Issued', wo.issuedAt ? wo.issuedAt.toISOString().slice(0, 10) : 'Not yet issued'],
  ]);

  pdf.heading('Manpower and billing rates');
  pdf.table(
    [
      { header: '#', width: 22 },
      { header: 'Role', width: 200 },
      { header: 'Headcount', width: 70, align: 'right' },
      { header: 'Duty hours', width: 70, align: 'right' },
      { header: 'Billing rate', width: 130, align: 'right' },
    ],
    t.lines.map((l, i) => [
      String(i + 1),
      `${l.description}${skillName(l.skillId.toHexString()) ? ` (${skillName(l.skillId.toHexString())})` : ''}`,
      String(l.headcount),
      `${l.dutyHours} h/day`,
      `${rupees(l.billRatePaise)}/${UNIT[l.unit] ?? l.unit}`,
    ]),
  );

  const sections: Array<[string, string]> = [
    ['Payment terms', t.paymentTerms],
    ['Overtime', t.overtimeTerms],
    ['Replacement', t.replacementTerms],
    ['Responsibilities', t.responsibilities],
    ['Taxes', t.taxes],
  ];
  for (const [title, body] of sections) {
    if (!body.trim()) continue;
    pdf.heading(title);
    pdf.paragraph(body, 9.5);
  }

  pdf.heading('Authorised signatures');
  const rows: Array<[string, string]> = t.signatories.map((s) => [
    s.side === 'SUPPLIER' ? supplier.legalName : companyName,
    `${s.name}, ${s.designation}`,
  ]);
  if (wo.clientSignature)
    rows.push([
      'Signed by client',
      `${wo.clientSignature.name}, ${wo.clientSignature.designation} on ${wo.clientSignature.at
        .toISOString()
        .replace('T', ' ')
        .slice(0, 16)} UTC${wo.clientSignature.ip ? ` from ${wo.clientSignature.ip}` : ''}`,
    ]);
  if (rows.length === 0) rows.push(['Signatures', 'Pending']);
  pdf.keyValues(rows);

  pdf.gap(14);
  pdf.paragraph(
    'This work order is generated electronically. The client signs it in the BijliWala360 company portal; ' +
      'the signature is recorded with the signer, time and IP address. No staff are deployed before it is signed.',
    8,
  );
  return pdf.toBuffer();
}
