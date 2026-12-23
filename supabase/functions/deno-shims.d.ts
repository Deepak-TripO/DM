// Ambient TypeScript declarations for Supabase Deno Edge Functions so IDE / tsc
// type-checking resolves Deno globals and URL/npm specifiers cleanly without Deno CLI.

declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
    toObject?(): Record<string, string>;
  };
  export function serve(handler: (req: Request) => Response | Promise<Response>): void;
}

declare module 'https://esm.sh/@supabase/supabase-js@2.49.4' {
  // Minimal structural typing compatible with Supabase JS v2 client usage in edge functions.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export type SupabaseClient = any;
  export function createClient(
    supabaseUrl: string,
    supabaseKey: string,
    options?: Record<string, unknown>,
  ): SupabaseClient;
}

declare module 'npm:jspdf@4.2.1' {
  export class jsPDF {
    constructor(options?: {
      orientation?: 'portrait' | 'landscape' | 'p' | 'l';
      unit?: 'pt' | 'px' | 'in' | 'mm' | 'cm' | 'ex' | 'em' | 'pc';
      format?: string | number[];
      compress?: boolean;
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
    internal: {
      pageSize: {
        getWidth(): number;
        getHeight(): number;
      };
      getNumberOfPages(): number;
    };
    setFillColor(r: number | string, g?: number, b?: number): this;
    setDrawColor(r: number | string, g?: number, b?: number): this;
    setTextColor(r: number | string, g?: number, b?: number): this;
    setLineWidth(width: number): this;
    setFont(fontName: string, fontStyle?: string): this;
    setFontSize(size: number): this;
    rect(x: number, y: number, w: number, h: number, style?: string): this;
    roundedRect(x: number, y: number, w: number, h: number, rx: number, ry: number, style?: string): this;
    line(x1: number, y1: number, x2: number, y2: number): this;
    text(text: string | string[], x: number, y: number, options?: Record<string, unknown>): this;
    addPage(format?: string | number[], orientation?: 'portrait' | 'landscape' | 'p' | 'l'): this;
    setPage(page: number): this;
    output(type: 'arraybuffer'): ArrayBuffer;
    output(type: string): unknown;
  }
  export default jsPDF;
}

declare module 'npm:jspdf-autotable@5.0.8' {
  import type { jsPDF } from 'npm:jspdf@4.2.1';
  export default function autoTable(doc: jsPDF, options: Record<string, unknown>): void;
}

declare module 'npm:nodemailer@6.9.16' {
  export interface SentMessageInfo {
    accepted?: string[];
    rejected?: string[];
    messageId?: string;
    response?: string;
  }
  export interface Transporter {
    sendMail(mailOptions: Record<string, unknown>): Promise<SentMessageInfo>;
    verify?(): Promise<boolean>;
  }
  const nodemailer: {
    createTransport(options: Record<string, unknown>): Transporter;
  };
  export default nodemailer;
}
