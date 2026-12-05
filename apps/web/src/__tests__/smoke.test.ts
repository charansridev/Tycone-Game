import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@tycoon-yatra/shared';

describe('web scaffold', () => {
  it('can import shared package constants', () => {
    expect(APP_NAME).toBe('Tycoon Yatra');
  });
});
