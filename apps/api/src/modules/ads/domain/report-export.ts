import ExcelJS from 'exceljs';

export interface ReportColumn<T> {
  header: string;
  value: (row: T) => string | number;
  /** Excel column width in characters. */
  width?: number;
  /** Excel number format, e.g. '0.00'. */
  numFmt?: string;
}

/**
 * Spreadsheet formula injection guard (OWASP "CSV injection"): text that a spreadsheet would treat
 * as a formula is prefixed with an apostrophe. Ad titles and campaign names are typed by staff.
 */
export function safeCell(value: string | number): string | number {
  if (typeof value === 'number') return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvField(value: string | number): string {
  const text = String(safeCell(value));
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel opens non-ASCII names (e.g. Hindi) correctly. */
export function toCsv<T>(rows: readonly T[], columns: readonly ReportColumn<T>[]): Buffer {
  const lines = [
    columns.map((c) => csvField(c.header)).join(','),
    ...rows.map((r) => columns.map((c) => csvField(c.value(r))).join(',')),
  ];
  return Buffer.concat([Buffer.from('﻿', 'utf8'), Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8')]);
}

/** One worksheet of data plus a "Filters" sheet describing exactly what the report covers. */
export async function toXlsx<T>(
  sheetName: string,
  rows: readonly T[],
  columns: readonly ReportColumn<T>[],
  filters: ReadonlyArray<[string, string]>,
): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.created = new Date();
  const sheet = book.addWorksheet(sheetName.slice(0, 31));
  sheet.columns = columns.map((c, i) => ({
    header: c.header,
    key: `c${i}`,
    width: c.width ?? Math.max(12, c.header.length + 2),
    ...(c.numFmt ? { style: { numFmt: c.numFmt } } : {}),
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of rows)
    sheet.addRow(Object.fromEntries(columns.map((c, i) => [`c${i}`, safeCell(c.value(r))])));

  const info = book.addWorksheet('Filters');
  info.columns = [
    { header: 'Filter', key: 'k', width: 18 },
    { header: 'Value', key: 'v', width: 40 },
  ];
  info.getRow(1).font = { bold: true };
  for (const [k, v] of filters) info.addRow({ k, v: safeCell(v) });

  return Buffer.from(await book.xlsx.writeBuffer());
}
