import { dropZeroCounts } from '../../libs/drop-zero-counts';

describe('dropZeroCounts', () => {
  it('leaves out the parts that count nothing', () => {
    expect(dropZeroCounts('Sent: 3 · Skipped: 0 · Check chat: 0 · Failed: 0')).toBe('Sent: 3');
    expect(dropZeroCounts('Sent: 0 · Skipped: 2.')).toBe('Skipped: 2.');
    expect(dropZeroCounts('2 shipped (20) · 0 upvotes (0) · 10 comments (10)')).toBe('2 shipped (20) · 10 comments (10)');
    expect(dropZeroCounts('送信済み：10 ·スキップ済み：0 ·失敗：1')).toBe('送信済み：10 · 失敗：1');
  });
  it('takes away a bracket that counts nothing', () => {
    expect(dropZeroCounts('Added 5 (0 skipped)')).toBe('Added 5');
    expect(dropZeroCounts('已添加 5 个表情符号（跳过 0 个）')).toBe('已添加 5 个表情符号');
    expect(dropZeroCounts('Added 5 (10 skipped)')).toBe('Added 5 (10 skipped)');
    expect(dropZeroCounts('3 comments (0)')).toBe('3 comments (0)');
  });
  it('keeps a line that has nothing else to say', () => {
    expect(dropZeroCounts('0 sent · 0 failed')).toBe('0 sent · 0 failed');
    expect(dropZeroCounts('Recap sent')).toBe('Recap sent');
  });
});
