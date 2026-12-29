import { describe, expect, it, vi } from 'vitest';
import { render, SAM, text } from '../test/render';
import type { AccountKey } from '../lib/types';
import { StepsPage } from './StepsPage';

vi.stubGlobal('window', { location: { hash: '' } });

const app = (over: Partial<AccountKey>): AccountKey => ({
  source_id: 1, kind: 'kochma', name: 'kochma', public_url: 'https://kochma.example.org', open_url: 'https://kochma.example.org', key_holder: 'household',
  has_key: false, hint: null, updated_at: null, connectable: true, connected: false, outdated: false, invited_by: 'Alex', may_invite: false, group_name: null,
  account_name: null, ...over,
});
const MACHMA = app({ source_id: 2, kind: 'machma', name: 'machma' });
const page = (apps: AccountKey[]) => render(<StepsPage />, [[['apps'], apps]], SAM, '/steps');

describe('the first steps', () => {
  it('shows what came with the invitation, by whom, and one button for all of it', () => {
    const html = page([app({}), MACHMA, app({ source_id: 3, kind: 'leistma', name: 'leistma', invited_by: null })]);
    expect(text(html)).toContain('Alex hat dich auch zu diesen Apps eingeladen.');
    expect(text(html)).toContain('2 Apps verbinden');
    // Not invited there: a detour now, it stays in the profile
    expect(text(html)).not.toContain('leistma');
    expect(html.match(/button primary/g)).toHaveLength(1);
  });

  it('is over when everything is connected', () => {
    const html = text(page([app({ connected: true, invited_by: null }), { ...MACHMA, connected: true, invited_by: null }]));
    expect(html).toContain('Alles ist verbunden.');
    expect(html).toContain('Zu „Heute“');
    expect(html).not.toContain('Später');
  });

  it('works without an invitation too, for all apps that can be connected', () => {
    const html = text(page([app({ invited_by: null }), { ...MACHMA, invited_by: null, connectable: false }]));
    expect(html).toContain('Verbinde deine Apps');
    expect(html).toContain('kochma verbinden');
    expect(html).not.toContain('machma');
  });
});
