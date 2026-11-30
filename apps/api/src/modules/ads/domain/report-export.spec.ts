import ExcelJS from 'exceljs';
import { ctrPercent } from '@bijliwala/contracts';
import { safeCell, toCsv, toXlsx, type ReportColumn } from './report-export';

interface Row {
  name: string;
  impressions: number;
  clicks: number;
}
const columns: ReportColumn<Row>[] = [
  { header: 'Name', value: (r) => r.name },
  { header: 'Impressions', value: (r) => r.impressions },
  { header: 'CTR (%)', value: (r) => ctrPercent(r.clicks, r.impressions), numFmt: '0.00' },
];

describe('CTR', () => {
  it('is clicks / impressions × 100 to 2 decimals, and 0 without impressions', () => {
    expect(ctrPercent(1, 3)).toBe(33.33);
    expect(ctrPercent(2, 3)).toBe(66.67);
    expect(ctrPercent(5, 1000)).toBe(0.5);
    expect(ctrPercent(0, 0)).toBe(0);
    expect(ctrPercent(3, 0)).toBe(0);
  });
});

describe('report export', () => {
  it('neutralises spreadsheet formulas but leaves numbers and plain text alone', () => {
    expect(safeCell('=HYPERLINK("http://evil")')).toBe('\'=HYPERLINK("http://evil")');
    expect(safeCell('+91 cables')).toBe("'+91 cables");
    expect(safeCell('-5% off')).toBe("'-5% off");
    expect(safeCell('@admin')).toBe("'@admin");
    expect(safeCell('Copper wire')).toBe('Copper wire');
    expect(safeCell(-3)).toBe(-3);
  });

  it('writes RFC 4180 CSV with a BOM, quoting commas, quotes and new lines', () => {
    const csv = toCsv(
      [
        { name: 'Pumps, motors', impressions: 300, clicks: 3 },
        { name: 'Say "hi"\nnow', impressions: 0, clicks: 0 },
        { name: '=1+1', impressions: 10, clicks: 1 },
      ],
      columns,
    );
    expect(csv.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    expect(csv.toString('utf8').slice(1).split('\r\n')).toEqual([
      'Name,Impressions,CTR (%)',
      '"Pumps, motors",300,1',
      '"Say ""hi""\nnow",0,0',
      "'=1+1,10,10",
      '',
    ]);
  });

  it('writes an Excel workbook with the data and the filters used', async () => {
    const body = await toXlsx(
      'Advertisements',
      [{ name: 'बिजली offer', impressions: 200, clicks: 3 }],
      columns,
      [
        ['From', '2026-12-01'],
        ['To', '2026-12-07'],
      ],
    );
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(body as unknown as ArrayBuffer);
    const sheet = book.getWorksheet('Advertisements')!;
    expect(sheet.getRow(1).values).toEqual([undefined, 'Name', 'Impressions', 'CTR (%)']);
    expect(sheet.getRow(2).values).toEqual([undefined, 'बिजली offer', 200, 1.5]);
    expect(sheet.getCell('C2').numFmt).toBe('0.00');
    expect(book.getWorksheet('Filters')!.getRow(2).values).toEqual([undefined, 'From', '2026-12-01']);
  });
});
