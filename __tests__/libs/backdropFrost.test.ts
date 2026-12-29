jest.mock('react-native-reanimated', () => ({ __esModule: true, makeMutable: (value: number) => ({ value }) }));

import { Image, Platform } from 'react-native';
import { FROST_FADE_MS, frostJustCame, getBackdropFrost, setBackdropFrost, setBackdropFrostSize, showBackdropFrost } from '../../libs/backdropFrost';
import { FROST_EVERY_MS, FROST_REST_MS, FROST_SNAPSHOT_SCRIPT } from '../../libs/backdropFrostScript';
import { setFeedScrolling } from '../../libs/scrollActivity';

describe('backdrop frost', () => {
  afterEach(() => setBackdropFrost(null));

  it('waits for the backdrop size before handing cards a picture', () => {
    setBackdropFrost('data:image/jpeg;base64,AAAA');
    expect(getBackdropFrost()).toBeNull();
    setBackdropFrostSize(390, 844);
    setBackdropFrost('data:image/jpeg;base64,AAAA');
    expect(getBackdropFrost()).toEqual({ uri: 'data:image/jpeg;base64,AAAA', width: 390, height: 844 });
  });

  describe('a new copy of the same wallpaper', () => {
    const uri = (n: number) => `data:image/png;base64,${n}`;
    let decoded: Record<string, () => void>;
    const os = Platform.OS;
    beforeEach(() => {
      jest.useFakeTimers();
      Platform.OS = 'android';
      decoded = {};
      jest.spyOn(Image, 'getSize').mockImplementation(((u: string, done: (w: number, h: number) => void) => { decoded[u] = () => done(96, 208); }) as typeof Image.getSize);
      setBackdropFrostSize(390, 844);
      setBackdropFrost(uri(0));
      jest.advanceTimersByTime(1000);
    });
    afterEach(() => { Platform.OS = os; setFeedScrolling(false); jest.restoreAllMocks(); jest.useRealTimers(); });

    it('fades in over panes that were waiting for the first one, and only for them', () => {
      expect(frostJustCame()).toBe(false);
      setBackdropFrost(null);
      showBackdropFrost(uri(1));
      decoded[uri(1)]();
      expect(frostJustCame()).toBe(true);
      jest.advanceTimersByTime(1000);
      expect(frostJustCame()).toBe(false);
      showBackdropFrost(uri(2));
      decoded[uri(2)]();
      expect(frostJustCame()).toBe(false);
    });

    it('reaches the cards once it is decoded, so they never stand empty', () => {
      showBackdropFrost(uri(1));
      expect(getBackdropFrost()?.uri).toBe(uri(0));
      decoded[uri(1)]();
      expect(getBackdropFrost()?.uri).toBe(uri(1));
    });

    it('fades in over the copy before it, which then goes', () => {
      showBackdropFrost(uri(1));
      decoded[uri(1)]();
      expect(getBackdropFrost()).toMatchObject({ uri: uri(1), was: uri(0) });
      jest.advanceTimersByTime(FROST_FADE_MS + 100);
      expect(getBackdropFrost()).toEqual({ uri: uri(1), width: 390, height: 844 });
    });

    it('never comes back after the theme dropped its picture or a newer copy came', () => {
      showBackdropFrost(uri(1));
      showBackdropFrost(uri(2));
      decoded[uri(2)]();
      decoded[uri(1)]();
      expect(getBackdropFrost()?.uri).toBe(uri(2));
      showBackdropFrost(uri(3));
      setBackdropFrost(null);
      decoded[uri(3)]();
      expect(getBackdropFrost()).toBeNull();
    });

    it('waits for a list that started to move', () => {
      showBackdropFrost(uri(1));
      setFeedScrolling(true);
      decoded[uri(1)]();
      jest.advanceTimersByTime(3000);
      expect(getBackdropFrost()?.uri).toBe(uri(0));
      setFeedScrolling(false);
      jest.advanceTimersByTime(1000);
      expect(getBackdropFrost()?.uri).toBe(uri(1));
    });
  });

  it('copies the scene inside its own frame (WebGL canvases are blank afterwards)', () => {
    expect(FROST_SNAPSHOT_SCRIPT).toContain('window.requestAnimationFrame = function');
    expect(FROST_SNAPSHOT_SCRIPT).toContain('ReactNativeWebView.postMessage');
  });

  describe('waits until the scene can be seen', () => {
    /** The script in a pretend page: one scene canvas in a host, frames run by hand. */
    const page = () => {
      jest.useFakeTimers();
      const posted: { frost: string; drawn: boolean }[] = [];
      const host = { style: { opacity: '0' }, parentElement: null };
      const scene = { parentElement: host, getBoundingClientRect: () => ({ left: 0, top: 0, width: 96, height: 200 }) };
      const look = { flat: false };
      const all: object[] = [scene];
      let frames: ((t: number) => void)[] = [];
      let shots = 0;
      const context = {
        fillRect() {}, drawImage() {}, putImageData() {},
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (look.flat ? 90 : (i * 7) % 255)) }),
      };
      const win: any = {
        innerWidth: 96, innerHeight: 200,
        requestAnimationFrame: (cb: (t: number) => void) => frames.push(cb),
        ReactNativeWebView: { postMessage: (m: string) => posted.push(JSON.parse(m)) },
      };
      const doc = {
        body: {}, querySelectorAll: () => all,
        createElement: () => ({ width: 0, height: 0, getContext: () => context, toDataURL: () => `data:image/png;base64,${'A'.repeat(300)}${shots++}` }),
      };
      new Function('window', 'document', 'getComputedStyle', FROST_SNAPSHOT_SCRIPT)(win, doc, () => ({ opacity: '1', display: 'block', visibility: 'visible' }));
      const frame = (draw = () => {}) => {
        win.requestAnimationFrame(draw);
        const run = frames;
        frames = [];
        run.forEach((cb) => cb(0));
      };
      return { posted, host, look, frame, win, all };
    };
    afterEach(() => jest.useRealTimers());

    it('takes nothing from a scene that is still hidden, and copies it in the frame it appears', () => {
      const { posted, host, frame } = page();
      for (let i = 0; i < 20; i++) { jest.advanceTimersByTime(1000); frame(); }
      expect(posted).toHaveLength(0);
      frame(() => { host.style.opacity = '1'; });
      expect(posted).toHaveLength(1);
      expect(posted[0].drawn).toBe(true);
    });

    it('waits for the film a scene is painted from, unless it failed', () => {
      const run = (change: object) => {
        const { posted, host, frame, all } = page();
        host.style.opacity = '1';
        const film = { ...all[0], tagName: 'VIDEO', readyState: 0, error: null };
        all.push(film);
        const wait = (times: number) => { for (let i = 0; i < times; i++) { jest.advanceTimersByTime(1000); frame(); } };
        wait(30);
        expect(posted).toHaveLength(0);
        Object.assign(film, change);
        wait(3);
        expect(posted.length).toBeGreaterThan(0);
        expect(posted[0].drawn).toBe(true);
      };
      run({ readyState: 4 });
      run({ error: {} });
    });

    it('does not lay one flat colour behind the cards while the scene loads', () => {
      const { posted, host, look, frame } = page();
      host.style.opacity = '1';
      look.flat = true;
      jest.advanceTimersByTime(1000);
      frame();
      expect(posted).toHaveLength(0);
      look.flat = false;
      jest.advanceTimersByTime(300);
      frame();
      expect(posted).toHaveLength(1);
      look.flat = true;
      for (let i = 0; i < 40; i++) { jest.advanceTimersByTime(200); frame(); }
      expect(posted).toHaveLength(1);
    });

    it('copies by the time the scene moved, never as a scroll comes to rest', () => {
      const { posted, host, frame, win } = page();
      host.style.opacity = '1';
      const run = (ms: number) => { for (let t = 0; t < ms; t += 50) { jest.advanceTimersByTime(50); frame(); } };
      run(1000);
      expect(posted).toHaveLength(1);
      run(FROST_EVERY_MS - 500);
      // Held through a long scroll: no frames, and nothing new to copy.
      win.__dehubListMoving = true;
      jest.advanceTimersByTime(20000);
      win.__dehubListMoving = false;
      win.__dehubListsRestedAt = Date.now();
      run(FROST_REST_MS - 100);
      expect(posted).toHaveLength(1);
      run(300);
      expect(posted).toHaveLength(2);
      run(FROST_EVERY_MS - 500);
      expect(posted).toHaveLength(2);
      run(600);
      expect(posted).toHaveLength(3);
    });
  });
});
