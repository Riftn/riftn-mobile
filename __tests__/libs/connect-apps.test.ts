import type { Connection } from '../../services/connector.service';
import { CONNECT_SWITCHES, appOf, connectRows, isOn, switched } from '../../libs/connect-apps';
import { PERMISSIONS } from '../../services/connector.service';

const link = (values: Partial<Connection>): Connection => ({ id: 'x', client_name: 'App', scopes: ['dehub:read'], expires_at: 1, ...values });
const pay = CONNECT_SWITCHES.find(item => item.id === 'pay')!;

describe('the apps on the connect page', () => {
  it('knows an app by where it answers, never by a website\'s own word', () => {
    expect(appOf(link({ client_name: 'Claude', host: 'claude.ai' }))).toBe('claude');
    expect(appOf(link({ client_name: 'Cursor', host: 'anysphere.cursor-mcp' }))).toBe('cursor');
    expect(appOf(link({ client_name: 'Visual Studio Code', host: '127.0.0.1:33418' }))).toBe('vscode');
    expect(appOf(link({ client_name: 'Anything', chatgpt: true }))).toBe('chatgpt');
    for (const host of ['evil.example', 'claude.ai.evil.example', 'notclaude.ai', 'anysphere.evil.example']) {
      for (const client_name of ['Claude', 'Cursor', 'VS Code', 'ChatGPT']) expect(appOf(link({ client_name, host }))).toBeUndefined();
    }
  });
  it('keeps the four apps in place, then lists every other connection once and leaves keys out', () => {
    const rows = connectRows([
      link({ id: 'old', client_name: 'Claude', host: 'claude.ai', used_at: 1 }), link({ id: 'new', client_name: 'Claude', host: 'claude.ai', used_at: 2 }),
      link({ id: 'owl', client_name: 'Night Owl', host: 'owl.example' }), link({ id: 'key', kind: 'key' }),
    ]);
    expect(rows.map(row => row.key)).toEqual(['chatgpt', 'claude', 'cursor', 'vscode', 'old', 'owl']);
    expect(rows[1].connection?.id).toBe('new');
  });
});

describe('the switches', () => {
  it('cover every permission exactly once', () => {
    expect(CONNECT_SWITCHES.flatMap(item => [...item.scopes]).sort()).toEqual(PERMISSIONS.map(({ scope }) => scope).sort());
  });
  it('never say off about something the app can still do, and take all of it away', () => {
    expect(isOn(pay, ['dehub:ads'])).toBe(true);
    expect(switched(pay, ['dehub:read', 'dehub:ads'], false)).toEqual(['dehub:read']);
    expect(switched(pay, ['dehub:read', 'dehub:ads'], true)).toEqual(['dehub:read', 'dehub:spend', 'dehub:ads']);
  });
});
