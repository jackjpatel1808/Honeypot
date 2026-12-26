import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const parseEntrySchema = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['expense', 'income'] },
    amountMinor: {
      type: 'integer',
      description: 'Total amount in integer minor units (paise/cents, or yen for JPY). 0 if unknown.',
    },
    currency: { type: 'string', description: '3-letter ISO 4217 uppercase code, e.g. INR, USD.' },
    merchant: { type: 'string', description: 'Merchant or short description, title cased.' },
    category: {
      type: 'string',
      enum: ['Food', 'Bills', 'Shopping', 'Travel', 'Other', 'Income'],
    },
    date: { type: 'string', description: 'Calendar date in YYYY-MM-DD format.' },
    splitPeople: {
      type: 'integer',
      description: 'Total number of people splitting the bill, or 0 if not split.',
    },
    splitWith: { type: 'string', description: 'Name(s) of people splitting, or empty string.' },
    repeat: {
      type: 'string',
      enum: ['none', 'daily', 'weekly', 'monthly', 'yearly'],
    },
  },
  required: [
    'type',
    'amountMinor',
    'currency',
    'merchant',
    'category',
    'date',
    'splitPeople',
    'splitWith',
    'repeat',
  ],
};

const scanReceiptSchema = {
  type: 'object',
  properties: {
    merchant: { type: 'string', description: 'Store or vendor name, title cased.' },
    type: { type: 'string', enum: ['expense', 'income'] },
    totalMinor: {
      type: 'integer',
      description: 'Final grand total in integer minor units (paise/cents, or yen for JPY). 0 if unreadable.',
    },
    taxMinor: {
      type: 'integer',
      description: 'Tax/GST/VAT in integer minor units, or 0 if not shown.',
    },
    tipMinor: {
      type: 'integer',
      description: 'Tip or gratuity in integer minor units, or 0 if not shown.',
    },
    currency: { type: 'string', description: '3-letter ISO 4217 uppercase code, e.g. INR, USD.' },
    date: { type: 'string', description: 'Calendar date YYYY-MM-DD from the receipt, or empty string if unreadable.' },
    category: {
      type: 'string',
      enum: ['Food', 'Bills', 'Shopping', 'Travel', 'Other', 'Income'],
    },
    note: { type: 'string', description: 'Short summary note for this receipt.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          amountMinor: { type: 'integer' },
        },
        required: ['name', 'amountMinor'],
      },
    },
  },
  required: ['merchant', 'type', 'totalMinor', 'taxMinor', 'tipMinor', 'currency', 'date', 'category', 'note', 'items'],
};

const parseStatementSchema = {
  type: 'object',
  properties: {
    statementSummary: {
      type: 'string',
      description: 'Short summary such as bank name and statement date range.',
    },
    transactions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Calendar date YYYY-MM-DD.' },
          merchant: { type: 'string', description: 'Short cleaned merchant or payee name.' },
          type: { type: 'string', enum: ['expense', 'income'] },
          amountMinor: {
            type: 'integer',
            description: 'Absolute transaction amount in integer minor units (multiply by 100 except 0-decimal currencies like JPY/KRW).',
          },
          currency: { type: 'string', description: '3-letter ISO 4217 uppercase code.' },
          category: {
            type: 'string',
            enum: ['Food', 'Bills', 'Shopping', 'Travel', 'Other', 'Income'],
          },
          note: { type: 'string', description: 'Brief description or reference.' },
        },
        required: ['date', 'merchant', 'type', 'amountMinor', 'currency', 'category', 'note'],
      },
    },
  },
  required: ['statementSummary', 'transactions'],
};

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.post('/api/parse-entry', async (req, res) => {
    try {
      const { text, today, defaultCurrency } = req.body ?? {};
      const cleanText = String(text ?? '').trim();
      if (!cleanText || cleanText.length > 240) {
        return res.status(400).json({ error: 'Provide an entry sentence (1–240 characters).' });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res
          .status(503)
          .json({ error: 'AI parser is not configured. Using offline parser instead.' });
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You parse short expense or income sentences into structured JSON. ' +
          'Return amounts strictly in integer minor units (multiply by 100 except JPY). ' +
          `Resolve relative dates against today=${today || '2026-12-24'}. ` +
          `Default currency is ${defaultCurrency || 'INR'}.`,
        input: cleanText,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: parseEntrySchema,
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'AI parser returned an empty response.' });
      }
      const parsed = JSON.parse(raw);
      return res.json(parsed);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI parser failed.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/scan-receipt', async (req, res) => {
    try {
      const { imageBase64, mimeType, today, defaultCurrency } = req.body ?? {};
      const cleanMime = String(mimeType ?? 'image/jpeg').trim().toLowerCase();
      const cleanData = String(imageBase64 ?? '').trim().replace(/^data:[^;]+;base64,/, '');
      if (!ALLOWED_IMAGE_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: 'Unsupported image type. Use JPEG, PNG, or WebP.' });
      }
      if (!cleanData || cleanData.length > 7_000_000) {
        return res.status(400).json({ error: 'Provide a valid receipt image under 5 MB.' });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res
          .status(503)
          .json({ error: 'Receipt scanning is not configured. Enter the total manually from the preview.' });
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You read receipt and bill images and extract structured expense data as JSON. ' +
          'Return all money values strictly as integer minor units (multiply by 100 except 0-decimal currencies like JPY/KRW). ' +
          `Default currency is ${String(defaultCurrency || 'INR').toUpperCase()}. ` +
          `If the receipt has no readable date, use "${today || '2026-12-24'}".`,
        input: [
          {
            type: 'image',
            mime_type: cleanMime,
            data: cleanData,
          },
          {
            type: 'text',
            text: 'Extract merchant, grand total, tax, tip, currency, date, category, short note, and up to 12 line items.',
          },
        ],
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: scanReceiptSchema,
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'Receipt scanner returned an empty response.' });
      }
      return res.json(JSON.parse(raw));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Receipt scanning failed.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/parse-statement', async (req, res) => {
    try {
      const { pdfBase64, today, defaultCurrency } = req.body ?? {};
      const cleanData = String(pdfBase64 ?? '').trim().replace(/^data:[^;]+;base64,/, '');
      if (!cleanData || cleanData.length > 7_500_000) {
        return res.status(400).json({ error: 'Provide a valid PDF statement under 5.5 MB.' });
      }
      // Basic PDF magic byte check (%PDF in base64 starts with JVBERi)
      if (!cleanData.startsWith('JVBERi')) {
        return res.status(400).json({ error: 'Selected file does not appear to be a valid PDF document.' });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res
          .status(503)
          .json({ error: 'AI statement parser is not configured. Use CSV import instead.' });
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You extract bank or card statement transactions into structured JSON. ' +
          'Return all amounts strictly as positive integer minor units (multiply by 100 except 0-decimal currencies like JPY/KRW). ' +
          'Set type to "expense" for debits/charges/withdrawals and "income" for credits/deposits/salary. ' +
          'Ignore opening/closing balance summary rows and page totals. ' +
          `Default currency is ${String(defaultCurrency || 'INR').toUpperCase()}. ` +
          `If a transaction has no year, infer against today=${today || '2026-12-24'}.`,
        input: [
          {
            type: 'document',
            mime_type: 'application/pdf',
            data: cleanData,
          },
          {
            type: 'text',
            text: 'Extract a short statementSummary and every transaction row with date, merchant, type, amountMinor, currency, category, and note.',
          },
        ],
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: parseStatementSchema,
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'Statement parser returned an empty response.' });
      }
      return res.json(JSON.parse(raw));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'PDF statement parsing failed.';
      return res.status(502).json({ error: message });
    }
  });

  app.get('/api/fx-rates', async (req, res) => {
    try {
      const rawBase = String(req.query.base ?? 'INR').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(rawBase)) {
        return res.status(400).json({ error: 'Invalid base currency code.' });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const upstream = await fetch(`https://open.er-api.com/v6/latest/${rawBase}`, {
          signal: controller.signal,
        });
        if (!upstream.ok) {
          return res.status(502).json({ error: 'FX rate service unavailable.' });
        }
        const payload = (await upstream.json()) as {
          result?: string;
          base_code?: string;
          time_last_update_unix?: number;
          rates?: Record<string, number>;
        };
        if (payload.result !== 'success' || !payload.rates) {
          return res.status(502).json({ error: 'FX rate service returned invalid data.' });
        }
        const updatedDate = payload.time_last_update_unix
          ? new Date(payload.time_last_update_unix * 1000).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        return res.json({
          base: payload.base_code || rawBase,
          date: updatedDate,
          rates: payload.rates,
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return res.status(502).json({ error: 'Offline or FX rate service unreachable.' });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: HOST, port: PORT },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Honeypot server running on http://${HOST}:${PORT}`);
  });
}

startServer();
