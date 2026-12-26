import { validDate } from '../money.js';
import { ISO_CURRENCIES, getCurrencyMeta, parseMajorToMinor } from './currency.js';
import { createEntryDraft } from './entryDraft.js';

const KNOWN_CURRENCIES = new Set(ISO_CURRENCIES.map((c) => c.code));

export const ALLOWED_RECEIPT_CATEGORIES = [
  'Food',
  'Bills',
  'Shopping',
  'Travel',
  'Other',
  'Income',
];

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];

function safeNonNegInt(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  return 0;
}

export function normalizeReceiptResult(raw = {}, { today, defaultCurrency = 'INR' } = {}) {
  const safeDefaultCurr = getCurrencyMeta(defaultCurrency).code;
  const candidateCurr = String(raw.currency || '').trim().toUpperCase();
  const currency = KNOWN_CURRENCIES.has(candidateCurr) ? candidateCurr : safeDefaultCurr;

  let amountMinor = safeNonNegInt(raw.totalMinor);
  if (amountMinor === 0 && raw.total !== undefined && raw.total !== null && raw.total !== '') {
    const parsed = parseMajorToMinor(String(raw.total), currency);
    if (parsed !== null && parsed > 0) amountMinor = parsed;
  }

  const taxMinor = safeNonNegInt(raw.taxMinor);
  const tipMinor = safeNonNegInt(raw.tipMinor);
  const rawCategory = String(raw.category || 'Other').trim();
  const matchedCategory =
    ALLOWED_RECEIPT_CATEGORIES.find((c) => c.toLowerCase() === rawCategory.toLowerCase()) || 'Other';

  const type = raw.type === 'income' || matchedCategory === 'Income' ? 'income' : 'expense';
  const date = typeof raw.date === 'string' && validDate(raw.date) ? raw.date : today;
  const merchant = String(raw.merchant || '').trim().slice(0, 80);
  const note = String(raw.note || merchant || '').trim().slice(0, 140);

  const items = Array.isArray(raw.items)
    ? raw.items
        .filter((it) => it && String(it.name || '').trim())
        .slice(0, 12)
        .map((it) => ({
          name: String(it.name).trim().slice(0, 60),
          amountMinor: safeNonNegInt(it.amountMinor),
        }))
    : [];

  const confidence =
    typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
      ? Math.max(0, Math.min(1, raw.confidence))
      : amountMinor > 0 && merchant
        ? 0.9
        : amountMinor > 0
          ? 0.65
          : 0.25;

  const draft = createEntryDraft({
    type,
    amountMinor,
    currency,
    date,
    merchant,
    category: type === 'income' ? 'Income' : matchedCategory,
    note,
    source: 'receipt',
  });

  return {
    draft,
    taxMinor,
    tipMinor,
    items,
    confidence,
  };
}

export function compressImageFileToBase64(file, { maxDim = 1280, quality = 0.8 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || typeof FileReader === 'undefined') {
      return reject(new Error('File reading is not available in this browser.'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const fallbackMime = SUPPORTED_IMAGE_MIME_TYPES.includes(file.type) ? file.type : 'image/jpeg';
      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        const [, base64 = ''] = dataUrl.split(',');
        return resolve({ base64, mimeType: fallbackMime, previewUrl: dataUrl });
      }
      const img = new Image();
      img.onerror = () => {
        const [, base64 = ''] = dataUrl.split(',');
        resolve({ base64, mimeType: fallbackMime, previewUrl: dataUrl });
      };
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || 1) * scale));
        const height = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const [, base64 = ''] = dataUrl.split(',');
          return resolve({ base64, mimeType: fallbackMime, previewUrl: dataUrl });
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', quality);
        const [, base64 = ''] = compressedUrl.split(',');
        resolve({ base64, mimeType: 'image/jpeg', previewUrl: compressedUrl });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function scanReceiptViaApi({ imageBase64, mimeType, today, defaultCurrency = 'INR' }) {
  try {
    const res = await fetch('/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, mimeType, today, defaultCurrency }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        receipt: null,
        error: payload.error || 'Could not scan receipt right now.',
      };
    }
    const receipt = normalizeReceiptResult(payload, { today, defaultCurrency });
    return { ok: true, receipt, error: '' };
  } catch {
    return {
      ok: false,
      receipt: null,
      error: 'Offline or server unreachable. Enter the total manually from the preview.',
    };
  }
}
