// MCP tool registry. Each entry exposes:
//   name          — tool name (snake_case, model-facing)
//   description   — what the tool does, when to use it (model-facing)
//   inputShape    — Zod shape (object key → schema) for argument validation
//   handler       — async ({ ...args }) => MCP tool result
//
// MCP tool results are: { content: [{ type, ... }], isError? }
// Content blocks supported: { type: "text", text } | { type: "image", data, mimeType }
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { reserveTennis } from './reserveTennis.js';
import { checkTennisAvailability } from './checkTennisAvailability.js';

async function imageBlock(filePath) {
  if (!filePath) return null;
  const buf = await readFile(filePath).catch(() => null);
  if (!buf) return null;
  return { type: 'image', data: buf.toString('base64'), mimeType: 'image/png' };
}

export const TOOLS = [
  {
    name: 'reserve_tennis',
    description:
      'Reserve the AVA Ballston tennis court for a 90-minute block on a given date. ' +
      'The court has fixed 90-minute blocks starting at 7:00, 8:30, 10:00, 11:30 AM, ' +
      'and 1:00, 2:30, 4:00, 5:30, 7:00 PM. The desired time will be snapped to the ' +
      'nearest available block, skipping any already-taken slots. Party size is fixed at 2. ' +
      'IMPORTANT: Always confirm the exact date, block start time, and intent with the user ' +
      'BEFORE calling this tool — a successful call books the court and is not auto-cancelled.',
    inputShape: {
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Reservation date in YYYY-MM-DD'),
      time: z.string().regex(/^\d{2}:\d{2}$/).describe('Desired start time in 24h HH:MM (will be snapped to nearest 90-min block)'),
    },
    handler: async ({ date, time }) => {
      const result = await reserveTennis({ date, time });
      const content = [{ type: 'text', text: result.message }];
      const img = await imageBlock(result.screenshotPath);
      if (img) content.push(img);
      return { content, isError: !result.ok };
    },
  },
  {
    name: 'check_tennis_availability',
    description:
      'Read-only: list which of the 9 daily 90-minute tennis blocks are free vs. taken ' +
      'on a given date at the AVA Ballston tennis court. Use this to find a free slot ' +
      'before calling reserve_tennis, or to answer "is the court free at X?" questions.',
    inputShape: {
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Date to check, YYYY-MM-DD'),
    },
    handler: async ({ date }) => {
      const result = await checkTennisAvailability({ date });
      return { content: [{ type: 'text', text: result.message }], isError: !result.ok };
    },
  },
];
