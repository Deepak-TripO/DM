import { forwardRef, useEffect, useRef, useState } from 'react';
import { Globe, Mail, MapPin, Phone } from 'lucide-react';
import suppliedInvoiceTemplateImg from '@/assets/mid-data-invoice-template.jpg';
import {
  DEFAULT_TEMPLATE_DEFAULTS,
  DEFAULT_TEMPLATE_LOGO_SENTINEL,
  type InvoicePaymentMethod,
  type MidDataInvoiceItem,
  type MidDataInvoiceProjectSnapshot,
  type MidDataInvoiceTemplate,
} from '@/services/midDataInvoiceService';

export interface InvoiceDocumentData {
  invoice_number: string;
  invoice_date: string;
  item_name?: string;
  amount?: number;
  items?: MidDataInvoiceItem[];
  payment_method: InvoicePaymentMethod;
  payment_method_custom?: string | null;
  project_snapshot: MidDataInvoiceProjectSnapshot;
  template: MidDataInvoiceTemplate;
  isTemplatePreview?: boolean;
}

const TEMPLATE_WIDTH = 724;
const TEMPLATE_HEIGHT = 1024;
const TOP_SLICE_HEIGHT = 474; // Up through the navy S.No | Item | Rate | Amount header
const BOTTOM_SLICE_START = 584; // Clean white space immediately below the reference table
const BOTTOM_SLICE_HEIGHT = TEMPLATE_HEIGHT - BOTTOM_SLICE_START; // 440px
const MASK_BG = '#FDFEFF';

const TEMPLATE_PAYMENT_ROWS = [
  { key: 'UPI', label: 'UPI', top: 724 },
  { key: 'Bank Transfer', label: 'Bank Transfer', top: 748 },
  { key: 'Card', label: 'Card Payment', top: 772 },
  { key: 'Other', label: 'Other', top: 796 },
] as const;

function formatInrAmount(val: number): string {
  return `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatInvoiceDate(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const parsed = new Date(year, month, day);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  const fallback = new Date(dateStr);
  return Number.isNaN(fallback.getTime())
    ? dateStr
    : fallback.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
}

function parseTermsLines(raw: string): string[] {
  return (raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function normalizeTextForComparison(text: string): string {
  return (text || '').replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

/**
 * Generates and downloads an A4 PDF directly from the rendered invoice sheet at its dynamic height.
 */
export async function exportInvoiceToPdf(element: HTMLElement, invoiceNumber: string): Promise<void> {
  const [{ default: jsPDF }, { toPng }] = await Promise.all([
    import('jspdf'),
    import('html-to-image'),
  ]);
  const captureHeight = Math.max(element.offsetHeight, element.scrollHeight, 600);
  const dataUrl = await toPng(element, {
    pixelRatio: 2.5,
    backgroundColor: '#ffffff',
    cacheBust: true,
    width: TEMPLATE_WIDTH,
    height: captureHeight,
  });

  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to render invoice image for PDF export'));
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 4;
  const maxWidth = pageWidth - margin * 2;
  const maxHeight = pageHeight - margin * 2;

  const aspect = img.height / img.width;
  let drawWidth = maxWidth;
  let drawHeight = drawWidth * aspect;

  if (drawHeight > maxHeight) {
    drawHeight = maxHeight;
    drawWidth = drawHeight / aspect;
  }

  const x = (pageWidth - drawWidth) / 2;
  const y = margin;

  doc.addImage(dataUrl, 'PNG', x, y, drawWidth, drawHeight);
  doc.save(`${invoiceNumber || 'Invoice'}.pdf`);
}

/**
 * Prints only the rendered invoice sheet cleanly onto A4 without sidebar or app UI.
 */
export async function printInvoiceSheet(element: HTMLElement, invoiceNumber: string): Promise<void> {
  const { toPng } = await import('html-to-image');
  const captureHeight = Math.max(element.offsetHeight, element.scrollHeight, 600);
  const dataUrl = await toPng(element, {
    pixelRatio: 2.5,
    backgroundColor: '#ffffff',
    cacheBust: true,
    width: TEMPLATE_WIDTH,
    height: captureHeight,
  });

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    throw new Error('Unable to open print preview');
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
  <head>
    <title>${invoiceNumber}</title>
    <style>
      @page { size: A4 portrait; margin: 4mm; }
      html, body { margin: 0; padding: 0; background: #ffffff; }
      .sheet { display: flex; justify-content: center; align-items: flex-start; width: 100%; }
      img { max-width: 100%; max-height: 288mm; width: auto; height: auto; display: block; }
    </style>
  </head>
  <body>
    <div class="sheet"><img src="${dataUrl}" alt="${invoiceNumber}" /></div>
  </body>
</html>`);
  doc.close();

  await new Promise<void>((resolve) => {
    const img = doc.querySelector('img');
    if (img && !img.complete) {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    } else {
      setTimeout(resolve, 150);
    }
  });

  iframe.contentWindow.focus();
  iframe.contentWindow.print();

  setTimeout(() => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }, 1500);
}

/**
 * Image-backed invoice document reproducing the supplied template image with dynamic item table height
 * so 1 item produces 1 row, 2 items produce 2 rows, and N items scale cleanly with zero empty rows.
 */
export const InvoiceDocument = forwardRef<HTMLDivElement, { data: InvoiceDocumentData }>(
  function InvoiceDocument({ data }, ref) {
    const outerRef = useRef<HTMLDivElement>(null);
    const sheetContainerRef = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    const [sheetHeight, setSheetHeight] = useState(TEMPLATE_HEIGHT);

    const {
      invoice_number,
      invoice_date,
      item_name,
      amount,
      items: explicitItems,
      payment_method,
      payment_method_custom,
      project_snapshot,
      template,
      isTemplatePreview = false,
    } = data;

    const lineItems: MidDataInvoiceItem[] =
      explicitItems && explicitItems.length > 0
        ? explicitItems
        : [{ item_name: item_name || '', amount: Number(amount || 0) }];

    const computedTotal = lineItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);

    useEffect(() => {
      const outer = outerRef.current;
      const sheet = sheetContainerRef.current;
      if (!outer || !sheet) return;

      const updateLayout = () => {
        const availableWidth = outer.clientWidth;
        if (availableWidth > 0) {
          setScale(Math.min(1, availableWidth / TEMPLATE_WIDTH));
        }
        const h = sheet.offsetHeight;
        if (h > 0) {
          setSheetHeight(h);
        }
      };

      updateLayout();
      const observer = new ResizeObserver(updateLayout);
      observer.observe(outer);
      observer.observe(sheet);
      return () => observer.disconnect();
    }, [lineItems.length, isTemplatePreview]);

    const hasCustomLogo = template.company_logo !== DEFAULT_TEMPLATE_LOGO_SENTINEL;

    const resolvedEmail = template.company_email ?? DEFAULT_TEMPLATE_DEFAULTS.company_email;
    const resolvedWebsite = template.company_website ?? DEFAULT_TEMPLATE_DEFAULTS.company_website;

    const isDefaultCompanyText =
      normalizeTextForComparison(template.company_name) ===
        normalizeTextForComparison(DEFAULT_TEMPLATE_DEFAULTS.company_name) &&
      normalizeTextForComparison(template.company_address) ===
        normalizeTextForComparison(DEFAULT_TEMPLATE_DEFAULTS.company_address) &&
      normalizeTextForComparison(resolvedEmail) ===
        normalizeTextForComparison(DEFAULT_TEMPLATE_DEFAULTS.company_email) &&
      normalizeTextForComparison(resolvedWebsite) ===
        normalizeTextForComparison(DEFAULT_TEMPLATE_DEFAULTS.company_website);

    const isManualInvoice = project_snapshot.project_type === 'manual';
    const isMetaInvoice = project_snapshot.project_type === 'meta';
    const supportsDetailedLinesAndPayment = isManualInvoice || isMetaInvoice;
    const effectiveTermsText =
      isManualInvoice && project_snapshot.payment_terms?.trim()
        ? project_snapshot.payment_terms.trim()
        : template.terms_and_conditions;

    const isDefaultTerms =
      !(isManualInvoice && project_snapshot.payment_terms?.trim()) &&
      normalizeTextForComparison(effectiveTermsText) ===
        normalizeTextForComparison(DEFAULT_TEMPLATE_DEFAULTS.terms_and_conditions);

    const termsLines = parseTermsLines(effectiveTermsText);
    const resolvedTotal = computedTotal > 0 ? computedTotal : Number(amount || 0);
    const resolvedSubtotal = isManualInvoice
      ? Number(project_snapshot.subtotal ?? resolvedTotal)
      : resolvedTotal;
    const resolvedGrandTotal = isManualInvoice
      ? Number(project_snapshot.grand_total ?? resolvedTotal)
      : resolvedTotal;
    const resolvedPaid = supportsDetailedLinesAndPayment
      ? Number(project_snapshot.paid_amount ?? resolvedGrandTotal)
      : resolvedTotal;
    const resolvedRemaining = supportsDetailedLinesAndPayment
      ? Math.max(
          0,
          Number(project_snapshot.remaining_amount ?? resolvedGrandTotal - resolvedPaid)
        )
      : 0;
    const formattedSubtotal = formatInrAmount(resolvedSubtotal);
    const formattedPaidAmount = formatInrAmount(resolvedPaid);
    const formattedTotal = formatInrAmount(resolvedGrandTotal);
    const formattedDate = formatInvoiceDate(invoice_date);
    const formattedDueDate =
      isManualInvoice && project_snapshot.due_date
        ? formatInvoiceDate(project_snapshot.due_date)
        : '';

    const activeRowKey =
      payment_method === 'UPI' || payment_method === 'Bank Transfer' || payment_method === 'Card'
        ? payment_method
        : 'Other';

    const otherSelectedNote =
      activeRowKey === 'Other'
        ? payment_method === 'Other'
          ? payment_method_custom?.trim() || ''
          : payment_method
        : '';

    const setRefs = (node: HTMLDivElement | null) => {
      sheetContainerRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    const renderHeaderCustomOverlays = () => (
      <>
        {hasCustomLogo && (
          <div
            className="absolute flex items-center justify-center overflow-hidden"
            style={{
              left: '34px',
              top: '56px',
              width: '164px',
              height: '108px',
              backgroundColor: MASK_BG,
            }}
          >
            {template.company_logo ? (
              <img
                src={template.company_logo}
                alt={template.company_name || 'Company Logo'}
                className="max-w-full max-h-full w-auto h-auto object-contain"
              />
            ) : null}
          </div>
        )}

        {!isDefaultCompanyText && (
          <div
            className="absolute flex flex-col justify-start gap-1.5 overflow-hidden"
            style={{
              left: '214px',
              top: '54px',
              width: '270px',
              height: '154px',
              backgroundColor: MASK_BG,
            }}
          >
            <h2 className="text-[19px] font-bold text-[#093E8A] leading-[1.15] whitespace-pre-line break-words">
              {template.company_name}
            </h2>
            {template.company_address ? (
              <div className="flex items-start gap-1.5 text-[11px] text-[#1E293B] leading-[1.35]">
                <MapPin className="h-3.5 w-3.5 text-[#093E8A] shrink-0 mt-0.5" />
                <span className="whitespace-pre-line break-words">{template.company_address}</span>
              </div>
            ) : null}
            {resolvedEmail ? (
              <div className="flex items-center gap-1.5 text-[11px] text-[#1E293B] leading-[1.35]">
                <Mail className="h-3.5 w-3.5 text-[#093E8A] shrink-0" />
                <span className="truncate break-all">{resolvedEmail}</span>
              </div>
            ) : null}
            {resolvedWebsite ? (
              <div className="flex items-center gap-1.5 text-[11px] text-[#1E293B] leading-[1.35]">
                <Globe className="h-3.5 w-3.5 text-[#093E8A] shrink-0" />
                <span className="truncate break-all">{resolvedWebsite}</span>
              </div>
            ) : null}
          </div>
        )}
      </>
    );

    const renderTermsOverlay = (topPx: number) =>
      !isDefaultTerms && termsLines.length > 0 ? (
        <div
          className="absolute space-y-1 text-[12px] text-[#1E293B] leading-[1.45] overflow-hidden"
          style={{
            left: '52px',
            top: `${topPx}px`,
            width: '450px',
            height: '105px',
            backgroundColor: MASK_BG,
          }}
        >
          {termsLines.map((line, index) => {
            const hasNumberPrefix = /^\d+[.)]\s/.test(line);
            return (
              <p key={index} className="break-words">
                {hasNumberPrefix ? line : `${index + 1}. ${line}`}
              </p>
            );
          })}
        </div>
      ) : null;

    // Template Tab Preview: renders the exact 724x1024 supplied reference image
    if (isTemplatePreview) {
      return (
        <div
          ref={outerRef}
          className="w-full flex justify-center overflow-hidden"
          style={{ height: `${Math.round(TEMPLATE_HEIGHT * scale)}px` }}
        >
          <div
            style={{
              width: `${TEMPLATE_WIDTH}px`,
              height: `${TEMPLATE_HEIGHT}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top center',
            }}
            className="shrink-0"
          >
            <div
              ref={setRefs}
              className="relative w-[724px] h-[1024px] bg-white text-[#1E293B] shadow-lg rounded-lg overflow-hidden border border-[#E2E8F0] select-text"
              style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
            >
              <img
                src={suppliedInvoiceTemplateImg}
                alt="MID Technology Invoice Template"
                className="absolute inset-0 w-[724px] h-[1024px] object-contain pointer-events-none select-none"
              />
              {renderHeaderCustomOverlays()}
              {renderTermsOverlay(884)}
            </div>
          </div>
        </div>
      );
    }

    // Dynamic 3-Band Invoice (Entry Preview, Saved Invoice View, Print, PDF Export):
    // Exact supplied header + dynamic N-row table (zero empty rows) + exact supplied footer
    return (
      <div
        ref={outerRef}
        className="w-full flex justify-center overflow-hidden"
        style={{ height: `${Math.round(sheetHeight * scale)}px` }}
      >
        <div
          style={{
            width: `${TEMPLATE_WIDTH}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top center',
          }}
          className="shrink-0"
        >
          <div
            ref={setRefs}
            className="relative w-[724px] bg-white text-[#1E293B] shadow-lg rounded-lg overflow-hidden border border-[#E2E8F0] select-text flex flex-col"
            style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
          >
            {/* BAND 1: Top Header + Bill To + Navy Table Header (exact pixels 0..474) */}
            <div
              className="relative w-[724px] overflow-hidden shrink-0"
              style={{ height: `${TOP_SLICE_HEIGHT}px` }}
            >
              <img
                src={suppliedInvoiceTemplateImg}
                alt="Invoice Header"
                className="w-[724px] h-[1024px] max-w-none pointer-events-none select-none block"
              />

              {renderHeaderCustomOverlays()}

              {/* Invoice No. Value */}
              <div
                className="absolute flex items-center"
                style={{
                  left: '574px',
                  top: '149px',
                  width: '132px',
                  height: '22px',
                  backgroundColor: MASK_BG,
                }}
              >
                <span className="text-[13px] font-medium text-[#1E293B] tabular-nums">
                  {invoice_number}
                </span>
              </div>

              {/* Invoice Date Value */}
              <div
                className="absolute flex items-center"
                style={{
                  left: '568px',
                  top: '178px',
                  width: '138px',
                  height: '22px',
                  backgroundColor: MASK_BG,
                }}
              >
                <span className="text-[13px] font-medium text-[#1E293B]">{formattedDate}</span>
              </div>

              {formattedDueDate && (
                <div
                  className="absolute flex items-center"
                  style={{
                    left: '485px',
                    top: '205px',
                    width: '220px',
                    height: '20px',
                    backgroundColor: MASK_BG,
                  }}
                >
                  <span className="text-[12px] font-semibold text-[#093E8A]">
                    Due Date :{' '}
                    <span className="font-medium text-[#1E293B]">{formattedDueDate}</span>
                  </span>
                </div>
              )}

              {/* Bill To Dynamic Content */}
              <div
                className="absolute space-y-1 overflow-hidden"
                style={{
                  left: '36px',
                  top: '274px',
                  width: '440px',
                  height: '136px',
                  backgroundColor: MASK_BG,
                }}
              >
                <h3 className="text-[18px] font-extrabold text-[#0F172A] leading-tight break-words">
                  {project_snapshot.primary_name}
                </h3>
                {project_snapshot.project_type !== 'maintenance' &&
                  (project_snapshot.invoice_title ||
                    project_snapshot.meta_project ||
                    project_snapshot.secondary_name) && (
                    <p className="text-[12.5px] font-medium text-[#1E293B] break-words">
                      {project_snapshot.invoice_title ||
                        project_snapshot.meta_project ||
                        project_snapshot.secondary_name}
                      {project_snapshot.college_name ? ` · ${project_snapshot.college_name}` : ''}
                      {project_snapshot.studying_year ? ` (${project_snapshot.studying_year})` : ''}
                    </p>
                  )}
                {project_snapshot.location && (
                  <p className="text-[12.5px] text-[#1E293B] whitespace-pre-line break-words">
                    {project_snapshot.location}
                  </p>
                )}
                {project_snapshot.mobile_number && (
                  <p className="flex items-center gap-1.5 text-[12.5px] text-[#1E293B] pt-0.5">
                    <Phone className="h-3.5 w-3.5 text-[#093E8A] shrink-0" />
                    <span>{project_snapshot.mobile_number}</span>
                  </p>
                )}
                {isManualInvoice && project_snapshot.email && (
                  <p className="flex items-center gap-1.5 text-[12.5px] text-[#1E293B]">
                    <Mail className="h-3.5 w-3.5 text-[#093E8A] shrink-0" />
                    <span>{project_snapshot.email}</span>
                  </p>
                )}
              </div>
            </div>

            {/* BAND 2: Dynamic Item Table Body (exactly N rows, zero empty spacer rows) */}
            <div
              className="bg-white border-x border-b border-[#093E8A] rounded-b-xl overflow-hidden"
              style={{ marginLeft: '27px', width: '671px' }}
            >
              <table className="w-full border-collapse text-[13px] table-fixed">
                <tbody>
                  {lineItems.map((row, idx) => {
                    const isEvenRow = idx % 2 === 1;
                    const isLastRow = idx === lineItems.length - 1;
                    const rowRate = formatInrAmount(
                      supportsDetailedLinesAndPayment && row.rate != null ? row.rate : row.amount
                    );
                    const rowTotal = formatInrAmount(row.amount);
                    return (
                      <tr
                        key={idx}
                        className={`${isEvenRow ? 'bg-[#EBF3FE]' : 'bg-white'} ${
                          !isLastRow ? 'border-b border-[#CADAE9]' : ''
                        }`}
                      >
                        <td className="w-[69px] py-2.5 text-center font-medium text-[#1E293B] border-r border-[#CADAE9] align-middle">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-[#0F172A] break-words align-middle">
                          <span>{row.item_name}</span>
                          {isManualInvoice && row.quantity != null && (
                            <span className="ml-2 text-[11.5px] font-normal text-[#475569]">
                              (Qty: {row.quantity})
                            </span>
                          )}
                        </td>
                        <td className="w-[140px] pr-6 py-2.5 text-right font-medium text-[#1E293B] whitespace-nowrap align-middle tabular-nums">
                          {rowRate}
                        </td>
                        <td className="w-[142px] pr-5 py-2.5 text-right font-medium text-[#0F172A] whitespace-nowrap align-middle tabular-nums">
                          {rowTotal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {isManualInvoice &&
                ((Number(project_snapshot.discount || 0) > 0) ||
                  (Number(project_snapshot.tax_amount || 0) > 0) ||
                  resolvedRemaining > 0 ||
                  Boolean(project_snapshot.additional_notes?.trim())) && (
                  <div className="border-t border-[#CADAE9] bg-[#F8FAFC] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#334155]">
                    <div className="space-y-0.5 max-w-[380px]">
                      {project_snapshot.additional_notes?.trim() && (
                        <p className="break-words">
                          <span className="font-semibold text-[#0F172A]">Notes: </span>
                          {project_snapshot.additional_notes.trim()}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 tabular-nums ml-auto">
                      {Number(project_snapshot.discount || 0) > 0 && (
                        <span>
                          Discount:{' '}
                          <strong className="text-[#0F172A]">
                            -{formatInrAmount(Number(project_snapshot.discount))}
                          </strong>
                        </span>
                      )}
                      {Number(project_snapshot.tax_amount || 0) > 0 && (
                        <span>
                          Tax / GST
                          {project_snapshot.tax_percent ? ` (${project_snapshot.tax_percent}%)` : ''}
                          :{' '}
                          <strong className="text-[#0F172A]">
                            +{formatInrAmount(Number(project_snapshot.tax_amount))}
                          </strong>
                        </span>
                      )}
                      {resolvedRemaining > 0 && (
                        <span>
                          Balance Due:{' '}
                          <strong className="text-[#B45309]">
                            {formatInrAmount(resolvedRemaining)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}
            </div>

            {/* BAND 3: Bottom Totals + Payment Method + Terms + Waves (exact pixels 584..1024) */}
            <div
              className="relative w-[724px] overflow-hidden shrink-0"
              style={{ height: `${BOTTOM_SLICE_HEIGHT}px` }}
            >
              <img
                src={suppliedInvoiceTemplateImg}
                alt="Invoice Footer"
                className="w-[724px] h-[1024px] max-w-none pointer-events-none select-none block"
                style={{ marginTop: `-${BOTTOM_SLICE_START}px` }}
              />

              {/* Totals Numeric Values */}
              <div
                className="absolute flex items-center justify-end"
                style={{
                  left: '550px',
                  top: `${614 - BOTTOM_SLICE_START}px`,
                  width: '146px',
                  height: '24px',
                  backgroundColor: MASK_BG,
                }}
              >
                <span className="text-[13.5px] font-medium text-[#1E293B] tabular-nums pr-1">
                  {formattedSubtotal}
                </span>
              </div>

              <div
                className="absolute flex items-center justify-end"
                style={{
                  left: '550px',
                  top: `${645 - BOTTOM_SLICE_START}px`,
                  width: '146px',
                  height: '24px',
                  backgroundColor: MASK_BG,
                }}
              >
                <span className="text-[13.5px] font-medium text-[#1E293B] tabular-nums pr-1">
                  {formattedPaidAmount}
                </span>
              </div>

              <div
                className="absolute flex items-center justify-end"
                style={{
                  left: '550px',
                  top: `${692 - BOTTOM_SLICE_START}px`,
                  width: '146px',
                  height: '26px',
                  backgroundColor: MASK_BG,
                }}
              >
                <span className="text-[15.5px] font-extrabold text-[#093E8A] tabular-nums pr-1">
                  {formattedTotal}
                </span>
              </div>

              {/* Payment Method Active Radio Overlay */}
              <div
                className="absolute"
                style={{
                  left: '52px',
                  top: `${721 - BOTTOM_SLICE_START}px`,
                  width: '320px',
                  height: '96px',
                  backgroundColor: MASK_BG,
                }}
              >
                {TEMPLATE_PAYMENT_ROWS.map((row) => {
                  const isSelected = activeRowKey === row.key;
                  const rowLabel =
                    row.key === 'Other' && isSelected && otherSelectedNote
                      ? `Other (${otherSelectedNote})`
                      : row.label;
                  const statusText = supportsDetailedLinesAndPayment
                    ? project_snapshot.invoice_status || 'Paid'
                    : 'Paid';
                  const statusBadgeLabel =
                    statusText === 'Paid' ? '(Paid ✓)' : `(${statusText})`;
                  const statusColorClass =
                    statusText === 'Paid'
                      ? 'text-[#16A34A]'
                      : statusText === 'Partial'
                        ? 'text-[#D97706]'
                        : 'text-[#DC2626]';
                  const payDateSuffix =
                    isManualInvoice && project_snapshot.payment_date
                      ? ` · ${formatInvoiceDate(project_snapshot.payment_date)}`
                      : '';

                  return (
                    <div
                      key={row.key}
                      className="absolute left-0 flex items-center gap-2 text-[12.5px] whitespace-nowrap"
                      style={{ top: `${row.top - 721}px`, height: '20px' }}
                    >
                      <span
                        className={
                          isSelected
                            ? 'flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#16A34A] bg-white shrink-0'
                            : 'flex h-4 w-4 items-center justify-center rounded-full border border-[#64748B] bg-white shrink-0'
                        }
                      >
                        {isSelected ? (
                          <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
                        ) : null}
                      </span>

                      <span
                        className={
                          isSelected
                            ? 'font-bold text-[#0F172A]'
                            : 'font-medium text-[#1E293B]'
                        }
                      >
                        {rowLabel}
                      </span>

                      {isSelected && (
                        <span className={`text-[12px] font-bold ${statusColorClass}`}>
                          {statusBadgeLabel}
                          {payDateSuffix}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {renderTermsOverlay(884 - BOTTOM_SLICE_START)}
            </div>
          </div>
        </div>
      </div>
    );
  }
);
