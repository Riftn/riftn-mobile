import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../libs/optionalNative', () => ({ optionalNativePackage: () => null }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A fresh start of the app on a phone whose fast store came up empty. */
async function relaunchWithEmptyStore() {
  await flush();
  jest.resetModules();
  jest.doMock('@react-native-async-storage/async-storage', () => AsyncStorage);
  require('../../libs/storage').storage.clearAll();
}

const CASES: [string, () => { change: () => void; read: () => unknown; ready: Promise<void> }, unknown][] = [
  ['post backgrounds in feeds stays off', () => {
    const m = require('../../libs/feed-post-bg-setting');
    return { change: () => m.setFeedPostBgEnabled(false), read: m.feedPostBgEnabled, ready: m.feedPostBgRestored };
  }, false],
  ['vibration on taps stays off', () => {
    const m = require('../../libs/haptics');
    return { change: () => m.setTapVibrationEnabled(false), read: m.tapVibrationEnabled, ready: m.tapVibrationRestored };
  }, false],
  ['comments keep their order', () => {
    const m = require('../../libs/comment-sort-pref');
    return { change: () => m.saveCommentSort('oldest'), read: m.readCommentSort, ready: m.commentSortRestored };
  }, 'oldest'],
  ['profile songs stay quiet', () => {
    const m = require('../../libs/profileSong');
    return { change: () => m.setProfileSongAutoplayAllowed(false), read: m.profileSongAutoplayAllowed, ready: m.profileSongAutoplayRestored };
  }, false],
];

describe('settings after the app is closed and reopened', () => {
  it.each(CASES)('%s', async (_name, load, expected) => {
    const first = load();
    await first.ready;
    first.change();
    expect(first.read()).toBe(expected);
    await relaunchWithEmptyStore();
    const second = load();
    expect(second.read()).not.toBe(expected);
    await second.ready;
    expect(second.read()).toBe(expected);
  });

  it('auto-translate and the hidden balance are put back too', async () => {
    require('../../libs/auto-translate-setting').setAutoTranslateEnabled(false);
    require('../../libs/balancePrivacy').setBalanceHidden(true);
    await relaunchWithEmptyStore();
    await require('../../libs/auto-translate-setting').autoTranslateRestored;
    await require('../../libs/balancePrivacy').balanceHiddenRestored;
    const { storage } = require('../../libs/storage');
    expect(storage.getString('dehub-auto-translate')).toBe('off');
    expect(storage.getBoolean('riftn.hideBalance')).toBe(true);
  });
});
