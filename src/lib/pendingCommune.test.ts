import { describe, it, expect, beforeEach, vi } from 'vitest';
import { clearPendingCommune, readPendingCommune, savePendingCommune } from './pendingCommune';

const LOIX = { code: '17207', name: 'Loix', departmentCode: '17', latitude: 46.2, longitude: -1.4, postcodes: ['17111'] };

beforeEach(() => localStorage.clear());

describe('pendingCommune', () => {
  it('keeps the commune until it is cleared', () => {
    savePendingCommune(LOIX);
    expect(readPendingCommune()).toEqual(LOIX);
    clearPendingCommune();
    expect(readPendingCommune()).toBeNull();
  });

  it.each(['not json', '{}', '{"code":"17207"}', 'null'])('ignores an unusable value: %s', value => {
    localStorage.setItem('pending_commune', value);
    expect(readPendingCommune()).toBeNull();
  });

  it('never breaks the page when storage is blocked', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => savePendingCommune(LOIX)).not.toThrow();
    expect(readPendingCommune()).toBeNull();
    set.mockRestore();
    get.mockRestore();
  });
});
