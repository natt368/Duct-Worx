import type { MatRow } from './report';

/* a leading = + - @ would be run as a formula by a spreadsheet, so it is marked as plain text */
const cell = (v: string) => '"' + (/^[=+\-@\t\r]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"';
/** The material list for a spreadsheet. The first character tells Excel the text is UTF-8. */
export const materialCsv = (rows: MatRow[]): string => '﻿' + [['Item', 'Amount', 'Weight'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
