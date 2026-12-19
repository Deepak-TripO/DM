import {
  PROJECT_LEAD_TAMIL_NADU_DISTRICTS,
  type CommercialImportInputRow,
  type CommercialImportRowFailure,
  type CommercialProjectLeadEntry,
  type CommercialProjectLeadStatus,
} from '@/services/projectLeadService';

export const COMMERCIAL_UPLOAD_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const COMMERCIAL_UPLOAD_MAX_ROWS = 5000;
export const SUPPORTED_SPREADSHEET_EXTENSIONS = ['.xlsx', '.xls', '.csv'] as const;

export type CommercialFieldKey =
  | 'company_name'
  | 'address'
  | 'district'
  | 'mobile_number'
  | 'service'
  | 'status';

export interface DetectedColumnMapping {
  field: CommercialFieldKey;
  label: string;
  required: boolean;
  sourceHeader: string | null;
  columnIndex: number;
}

export type ParsedCommercialRowCategory = 'valid' | 'duplicate' | 'invalid';

export interface ParsedCommercialPreviewRow {
  rowNumber: number;
  category: ParsedCommercialRowCategory;
  company_name: string;
  address: string;
  district: string;
  mobile_number: string;
  service: string;
  status: CommercialProjectLeadStatus | null;
  rawStatus: string;
  reasons: string[];
}

export interface CommercialUploadParseResult {
  fileName: string;
  sheetName: string;
  totalRows: number;
  detectedMappings: DetectedColumnMapping[];
  validRows: CommercialImportInputRow[];
  duplicateRows: ParsedCommercialPreviewRow[];
  invalidRows: ParsedCommercialPreviewRow[];
  previewRows: ParsedCommercialPreviewRow[];
}

const FIELD_METADATA: Array<{
  field: CommercialFieldKey;
  label: string;
  required: boolean;
  aliases: string[];
}> = [
  {
    field: 'company_name',
    label: 'Company Name',
    required: true,
    aliases: [
      'company name',
      'company',
      'business name',
      'business',
      'firm name',
      'firm',
      'client name',
      'client',
      'organization name',
      'organisation name',
      'organization',
      'organisation',
      'name',
    ],
  },
  {
    field: 'address',
    label: 'Address',
    required: true,
    aliases: [
      'address',
      'location',
      'full address',
      'company address',
      'office address',
      'street address',
      'street',
      'place',
    ],
  },
  {
    field: 'district',
    label: 'District',
    required: true,
    aliases: [
      'district',
      'city',
      'town',
      'location district',
      'tamil nadu district',
      'dist',
    ],
  },
  {
    field: 'mobile_number',
    label: 'Mobile Number',
    required: true,
    aliases: [
      'mobile number',
      'mobile',
      'mobile no',
      'phone',
      'phone number',
      'phone no',
      'contact number',
      'contact no',
      'contact',
      'whatsapp number',
      'whatsapp',
      'telephone',
      'tel',
      'cell',
    ],
  },
  {
    field: 'service',
    label: 'Service',
    required: true,
    aliases: [
      'service',
      'business service',
      'services',
      'service provided',
      'requirement',
      'product',
      'category',
      'work',
      'domain',
    ],
  },
  {
    field: 'status',
    label: 'Status',
    required: false,
    aliases: ['status', 'lead status', 'current status', 'state', 'stage'],
  },
];

const DISTRICT_CANONICAL_MAP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  const normalizeKey = (val: string) => val.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  for (const d of PROJECT_LEAD_TAMIL_NADU_DISTRICTS) {
    map.set(normalizeKey(d), d);
  }

  // Common district spelling/short-name aliases
  map.set('trichy', 'Tiruchirappalli (Trichy)');
  map.set('tiruchirappalli', 'Tiruchirappalli (Trichy)');
  map.set('tuticorin', 'Thoothukudi (Tuticorin)');
  map.set('thoothukudi', 'Thoothukudi (Tuticorin)');
  map.set('kancheepuram', 'Kanchipuram');
  map.set('kanniyakumari', 'Kanyakumari');
  map.set('sivaganga', 'Sivagangai');
  map.set('villupuram', 'Viluppuram');
  map.set('thiruvallur', 'Tiruvallur');
  map.set('thiruvannamalai', 'Tiruvannamalai');
  map.set('thiruvarur', 'Tiruvarur');
  map.set('the nilgiris', 'Nilgiris');
  map.set('ooty', 'Nilgiris');
  map.set('tiruppattur', 'Tirupathur');
  map.set('tiruppur', 'Tiruppur');
  map.set('tirupur', 'Tiruppur');
  return map;
})();

function normalizeHeaderToken(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeCellString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
}

function normalizeMobileKey(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

function normalizeCompanyDistrictKey(company: string, district: string): string {
  const c = company.toLowerCase().replace(/\s+/g, ' ').trim();
  const d = district.toLowerCase().replace(/\s+/g, ' ').trim();
  return `${c}|${d}`;
}

export function getSpreadsheetExtension(fileName: string): '.xlsx' | '.xls' | '.csv' | null {
  const lower = fileName.trim().toLowerCase();
  for (const ext of SUPPORTED_SPREADSHEET_EXTENSIONS) {
    if (lower.endsWith(ext)) return ext;
  }
  return null;
}

/** Validates extension, file size, and binary/text magic signature before invoking SheetJS. */
export function validateSpreadsheetFile(
  fileName: string,
  buffer: ArrayBuffer
): '.xlsx' | '.xls' | '.csv' {
  const ext = getSpreadsheetExtension(fileName);
  if (!ext) {
    throw new Error('Unsupported file format. Please upload a .xlsx, .xls, or .csv file.');
  }
  if (buffer.byteLength === 0) {
    throw new Error('The selected file is empty.');
  }
  if (buffer.byteLength > COMMERCIAL_UPLOAD_MAX_BYTES) {
    throw new Error('File size exceeds the 10 MB limit.');
  }

  const bytes = new Uint8Array(buffer.slice(0, Math.min(buffer.byteLength, 8192)));

  if (ext === '.xlsx') {
    const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
    if (!isZip) {
      throw new Error('Invalid .xlsx file content. Please select a genuine Excel (.xlsx) file.');
    }
  } else if (ext === '.xls') {
    const isOle2 =
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0 &&
      bytes[4] === 0xa1 &&
      bytes[5] === 0xb1 &&
      bytes[6] === 0x1a &&
      bytes[7] === 0xe1;
    const textPreview = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes)
      .trimStart()
      .toLowerCase();
    const isXmlOrHtmlExcel =
      textPreview.startsWith('<?xml') ||
      textPreview.startsWith('<workbook') ||
      textPreview.startsWith('<html') ||
      textPreview.startsWith('<table');
    if (!isOle2 && !isXmlOrHtmlExcel) {
      throw new Error('Invalid .xls file content. Please select a genuine Excel (.xls) file.');
    }
  } else if (ext === '.csv') {
    for (let i = 0; i < bytes.length; i += 1) {
      if (bytes[i] === 0x00) {
        throw new Error('Invalid CSV file content (binary data detected).');
      }
    }
    const text = new TextDecoder('utf-8', { fatal: false })
      .decode(buffer)
      .replace(/^\uFEFF/, '')
      .trim();
    if (!text) {
      throw new Error('The selected CSV file is empty.');
    }
  }

  return ext;
}

function matchHeaderToField(headerText: string): CommercialFieldKey | null {
  const token = normalizeHeaderToken(headerText);
  if (!token) return null;

  for (const meta of FIELD_METADATA) {
    if (meta.aliases.includes(token)) {
      return meta.field;
    }
  }

  // Soft partial fallback match for descriptive headings (e.g., "Primary Mobile Number")
  for (const meta of FIELD_METADATA) {
    if (
      meta.aliases.some(
        (alias) => alias.length >= 5 && (token.includes(alias) || alias.includes(token))
      )
    ) {
      return meta.field;
    }
  }

  return null;
}

/** Detects the best header row within the top rows and maps source columns to Commercial fields. */
export function detectCommercialColumnMappings(matrix: unknown[][]): {
  headerRowIndex: number;
  mappings: DetectedColumnMapping[];
} {
  let bestRowIndex = 0;
  let bestScore = -1;
  let bestColumnByField = new Map<CommercialFieldKey, { index: number; header: string }>();

  const scanLimit = Math.min(matrix.length, 5);
  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r] || [];
    const seenFields = new Map<CommercialFieldKey, { index: number; header: string }>();

    for (let c = 0; c < row.length; c += 1) {
      const rawHeader = normalizeCellString(row[c]);
      if (!rawHeader) continue;
      const field = matchHeaderToField(rawHeader);
      if (field && !seenFields.has(field)) {
        seenFields.set(field, { index: c, header: rawHeader });
      }
    }

    if (seenFields.size > bestScore) {
      bestScore = seenFields.size;
      bestRowIndex = r;
      bestColumnByField = seenFields;
    }
  }

  if (bestScore < 2) {
    throw new Error(
      'Could not detect Commercial columns. Expected headings such as Company Name, Address, District, Mobile Number, Service, and Status.'
    );
  }

  const mappings: DetectedColumnMapping[] = FIELD_METADATA.map((meta) => {
    const match = bestColumnByField.get(meta.field);
    return {
      field: meta.field,
      label: meta.label,
      required: meta.required,
      sourceHeader: match ? match.header : null,
      columnIndex: match ? match.index : -1,
    };
  });

  return { headerRowIndex: bestRowIndex, mappings };
}

function validateCommercialMobile(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Mobile Number is required.';
  if (!/^[+\d\s()-]+$/.test(trimmed)) {
    return 'Mobile Number must contain valid digits only (optional +, spaces, hyphens, or parentheses).';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return 'Mobile Number must contain 10 to 15 digits.';
  }
  return null;
}

function parseCommercialDistrict(raw: string): { value: string; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: '', error: 'District is required.' };
  }
  const key = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const canonical = DISTRICT_CANONICAL_MAP.get(key);
  if (!canonical) {
    return {
      value: trimmed,
      error: `Invalid District "${trimmed}" (must match a supported Tamil Nadu district).`,
    };
  }
  return { value: canonical, error: null };
}

function parseCommercialStatus(raw: string): {
  value: CommercialProjectLeadStatus | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') {
    return { value: null, error: null };
  }

  const token = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (token === 'complete' || token === 'completed') {
    return { value: 'Complete', error: null };
  }
  if (token === 'follow up' || token === 'followup') {
    return { value: 'Follow Up', error: null };
  }
  if (token === 'n a' || token === 'na') {
    return { value: 'N/A', error: null };
  }

  return {
    value: null,
    error: `Invalid Status "${trimmed}" (expected Complete, Follow Up, N/A, or blank).`,
  };
}

/** Transforms a raw 2D matrix into validated, duplicate-checked Commercial preview & import rows. */
export function buildCommercialImportPreview(
  fileName: string,
  sheetName: string,
  matrix: unknown[][],
  existingEntries: CommercialProjectLeadEntry[]
): CommercialUploadParseResult {
  const nonEmptyRows = matrix.filter((row) =>
    Array.isArray(row) && row.some((cell) => normalizeCellString(cell) !== '')
  );

  if (nonEmptyRows.length === 0) {
    throw new Error('The uploaded file does not contain any rows.');
  }

  const { headerRowIndex, mappings } = detectCommercialColumnMappings(nonEmptyRows);
  const dataRows = nonEmptyRows.slice(headerRowIndex + 1);

  if (dataRows.length === 0) {
    throw new Error('The uploaded file contains headings but no lead rows to import.');
  }
  if (dataRows.length > COMMERCIAL_UPLOAD_MAX_ROWS) {
    throw new Error(
      `The uploaded file has ${dataRows.length} rows, exceeding the ${COMMERCIAL_UPLOAD_MAX_ROWS}-row limit per upload.`
    );
  }

  const colMap = new Map<CommercialFieldKey, number>();
  mappings.forEach((m) => colMap.set(m.field, m.columnIndex));

  // Existing duplicate index
  const existingByMobile = new Map<string, string>();
  const existingByCompanyDistrict = new Map<string, string>();
  for (const existing of existingEntries) {
    const mobKey = normalizeMobileKey(existing.mobile_number || '');
    if (mobKey) existingByMobile.set(mobKey, existing.company_name);
    const cdKey = normalizeCompanyDistrictKey(existing.company_name || '', existing.district || '');
    if (cdKey !== '|') existingByCompanyDistrict.set(cdKey, existing.company_name);
  }

  const seenMobileInFile = new Map<string, number>();
  const seenCompanyDistrictInFile = new Map<string, number>();

  const validRows: CommercialImportInputRow[] = [];
  const duplicateRows: ParsedCommercialPreviewRow[] = [];
  const invalidRows: ParsedCommercialPreviewRow[] = [];
  const previewRows: ParsedCommercialPreviewRow[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const rawRow = dataRows[i] || [];
    const excelRowNumber = headerRowIndex + i + 2; // 1-indexed spreadsheet row

    const readCol = (field: CommercialFieldKey): string => {
      const idx = colMap.get(field) ?? -1;
      return idx >= 0 && idx < rawRow.length ? normalizeCellString(rawRow[idx]) : '';
    };

    const companyName = readCol('company_name');
    const address = readCol('address');
    const rawDistrict = readCol('district');
    const mobileNumber = readCol('mobile_number');
    const service = readCol('service');
    const rawStatus = readCol('status');

    const reasons: string[] = [];

    if (!companyName) {
      reasons.push('Company Name is required.');
    }
    if (!address) {
      reasons.push('Address is required.');
    }
    const districtParsed = parseCommercialDistrict(rawDistrict);
    if (districtParsed.error) {
      reasons.push(districtParsed.error);
    }
    const mobileError = validateCommercialMobile(mobileNumber);
    if (mobileError) {
      reasons.push(mobileError);
    }
    if (!service) {
      reasons.push('Service is required.');
    }
    const statusParsed = parseCommercialStatus(rawStatus);
    if (statusParsed.error) {
      reasons.push(statusParsed.error);
    }

    if (reasons.length > 0) {
      const invalidRow: ParsedCommercialPreviewRow = {
        rowNumber: excelRowNumber,
        category: 'invalid',
        company_name: companyName,
        address,
        district: districtParsed.value,
        mobile_number: mobileNumber,
        service,
        status: statusParsed.value,
        rawStatus,
        reasons,
      };
      invalidRows.push(invalidRow);
      previewRows.push(invalidRow);
      continue;
    }

    // Duplicate detection against existing DB entries and earlier rows in this file
    const mobKey = normalizeMobileKey(mobileNumber);
    const cdKey = normalizeCompanyDistrictKey(companyName, districtParsed.value);
    const duplicateReasons: string[] = [];

    if (mobKey && existingByMobile.has(mobKey)) {
      duplicateReasons.push(
        `Duplicate Mobile Number: already exists under "${existingByMobile.get(mobKey)}".`
      );
    } else if (existingByCompanyDistrict.has(cdKey)) {
      duplicateReasons.push(
        `Duplicate Lead: "${companyName}" (${districtParsed.value}) already exists.`
      );
    } else if (mobKey && seenMobileInFile.has(mobKey)) {
      duplicateReasons.push(
        `Duplicate Mobile Number in file (matches Row ${seenMobileInFile.get(mobKey)}).`
      );
    } else if (seenCompanyDistrictInFile.has(cdKey)) {
      duplicateReasons.push(
        `Duplicate Company + District in file (matches Row ${seenCompanyDistrictInFile.get(cdKey)}).`
      );
    }

    if (duplicateReasons.length > 0) {
      const dupRow: ParsedCommercialPreviewRow = {
        rowNumber: excelRowNumber,
        category: 'duplicate',
        company_name: companyName,
        address,
        district: districtParsed.value,
        mobile_number: mobileNumber,
        service,
        status: statusParsed.value,
        rawStatus,
        reasons: duplicateReasons,
      };
      duplicateRows.push(dupRow);
      previewRows.push(dupRow);
      continue;
    }

    if (mobKey) seenMobileInFile.set(mobKey, excelRowNumber);
    seenCompanyDistrictInFile.set(cdKey, excelRowNumber);

    const validPreview: ParsedCommercialPreviewRow = {
      rowNumber: excelRowNumber,
      category: 'valid',
      company_name: companyName,
      address,
      district: districtParsed.value,
      mobile_number: mobileNumber,
      service,
      status: statusParsed.value,
      rawStatus,
      reasons: [],
    };
    previewRows.push(validPreview);
    validRows.push({
      rowNumber: excelRowNumber,
      company_name: companyName,
      address,
      district: districtParsed.value,
      mobile_number: mobileNumber,
      service,
      status: statusParsed.value,
    });
  }

  return {
    fileName,
    sheetName,
    totalRows: dataRows.length,
    detectedMappings: mappings,
    validRows,
    duplicateRows,
    invalidRows,
    previewRows,
  };
}

/** Lazily loads SheetJS and parses an uploaded .xlsx, .xls, or .csv File safely without evaluating formulas or macros. */
export async function parseCommercialSpreadsheetFile(
  file: File,
  existingEntries: CommercialProjectLeadEntry[]
): Promise<CommercialUploadParseResult> {
  const buffer = await file.arrayBuffer();
  const ext = validateSpreadsheetFile(file.name, buffer);

  const XLSX = await import('xlsx');

  const workbook =
    ext === '.csv'
      ? XLSX.read(
          new TextDecoder('utf-8', { fatal: false }).decode(buffer).replace(/^\uFEFF/, ''),
          {
            type: 'string',
            cellFormula: false,
            cellHTML: false,
            cellNF: false,
            bookVBA: false,
            cellDates: false,
            raw: false,
          }
        )
      : XLSX.read(buffer, {
          type: 'array',
          cellFormula: false,
          cellHTML: false,
          cellNF: false,
          bookVBA: false,
          cellDates: false,
          raw: false,
        });

  const targetSheetName =
    workbook.SheetNames.find((name) => {
      const sheet = workbook.Sheets[name];
      return sheet && sheet['!ref'];
    }) || workbook.SheetNames[0];

  if (!targetSheetName || !workbook.Sheets[targetSheetName]) {
    throw new Error('No readable worksheet found in the uploaded file.');
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[targetSheetName], {
    header: 1,
    defval: '',
    blankrows: false,
    raw: false,
  });

  return buildCommercialImportPreview(file.name, targetSheetName, matrix, existingEntries);
}

function escapeCsvCell(raw: string | number): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface CommercialErrorReportEntry {
  rowNumber: number;
  category: 'Invalid' | 'Duplicate' | 'Failed';
  company_name: string;
  mobile_number: string;
  reason: string;
}

/** Generates a CSV error report covering skipped invalid rows, duplicates, and failed database rows. */
export function buildImportErrorReportCsv(
  invalidRows: ParsedCommercialPreviewRow[],
  duplicateRows: ParsedCommercialPreviewRow[],
  failedRows: CommercialImportRowFailure[]
): string {
  const rows: CommercialErrorReportEntry[] = [
    ...invalidRows.map((r) => ({
      rowNumber: r.rowNumber,
      category: 'Invalid' as const,
      company_name: r.company_name,
      mobile_number: r.mobile_number,
      reason: r.reasons.join(' | '),
    })),
    ...duplicateRows.map((r) => ({
      rowNumber: r.rowNumber,
      category: 'Duplicate' as const,
      company_name: r.company_name,
      mobile_number: r.mobile_number,
      reason: r.reasons.join(' | '),
    })),
    ...failedRows.map((r) => ({
      rowNumber: r.rowNumber,
      category: 'Failed' as const,
      company_name: r.company_name,
      mobile_number: r.mobile_number,
      reason: r.reason,
    })),
  ].sort((a, b) => a.rowNumber - b.rowNumber);

  const lines = [
    ['Row Number', 'Issue Type', 'Company Name', 'Mobile Number', 'Reason'].map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [r.rowNumber, r.category, r.company_name, r.mobile_number, r.reason]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}
