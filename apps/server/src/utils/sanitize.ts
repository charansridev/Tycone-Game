import crypto from 'node:crypto';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const PROFANITY_LIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'slut',
  'whore',
];

function stripUnsafeChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += input.charAt(i);
    }
  }
  return out.replace(/[<>]/g, '').trim();
}

export function sanitizeName(raw: string): string {
  const cleaned = stripUnsafeChars(raw).slice(0, 24);
  return cleaned.length > 0 ? cleaned : 'Traveler';
}

export function sanitizeChatText(raw: string): string {
  let cleaned = stripUnsafeChars(raw).slice(0, 300);
  for (const word of PROFANITY_LIST) {
    const pattern = new RegExp(`\\b${word}\\b`, 'gi');
    cleaned = cleaned.replace(pattern, '***');
  }
  return cleaned;
}

export function generateRoomCode(existingCheck: (code: string) => boolean): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      const idx = crypto.randomInt(0, ROOM_CODE_CHARS.length);
      code += ROOM_CODE_CHARS[idx] ?? 'A';
    }
    if (!existingCheck(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

export function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}
