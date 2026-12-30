import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useClientTree } from '../../screens/useClientTree';

it('keeps blocked-file notices out of the code viewer and drops responses for the previous client', async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  let finish: (value: Response) => void = () => {};
  const old = new Promise<Response>(resolve => { finish = resolve; });
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/web/')) return old;
    return { ok: true, json: async () => [{ type: 'file', name: 'Riftn.png', size: 700 }] } as Response;
  };
  try {
    const { result, unmount } = renderHook(() => useClientTree());
    act(() => { result.current.select('Xbox'); });
    await waitFor(() => expect(result.current.view.rows?.[0]?.name).toBe('Riftn.png'));
    await act(async () => {
      finish({ ok: true, json: async () => [{ type: 'file', name: 'README.md', size: 10 }] } as Response);
      await old;
    });
    expect(result.current.docsOnly).toBe(false);
    expect(result.current.view.rows?.[0]?.name).toBe('Riftn.png');
    act(() => { result.current.open(result.current.view.rows![0]); });
    expect(result.current.view.notice).toBeTruthy();
    expect(result.current.view.text).toBeUndefined();
    expect(result.current.view.rows).toBeUndefined();
    expect(calls.some(url => url.includes('/raw/'))).toBe(false);
    unmount();
  } finally {
    globalThis.fetch = original;
  }
});
