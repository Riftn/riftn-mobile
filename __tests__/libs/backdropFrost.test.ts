jest.mock('react-native-reanimated', () => ({ __esModule: true, makeMutable: (value: number) => ({ value }) }));

import { getBackdropFrost, scaleAlpha, setBackdropFrost, setBackdropFrostSize } from '../../libs/backdropFrost';
import { FROST_SNAPSHOT_SCRIPT } from '../../libs/backdropFrostScript';

describe('backdrop frost', () => {
  afterEach(() => setBackdropFrost(null));

  it('waits for the backdrop size before handing cards a picture', () => {
    setBackdropFrost('data:image/jpeg;base64,AAAA');
    expect(getBackdropFrost()).toBeNull();
    setBackdropFrostSize(390, 844);
    setBackdropFrost('data:image/jpeg;base64,AAAA');
    expect(getBackdropFrost()).toEqual({ uri: 'data:image/jpeg;base64,AAAA', width: 390, height: 844 });
  });

  it('thins the card tint that sits over the frost', () => {
    expect(scaleAlpha('rgba(10,20,30,0.7)', 0.5)).toBe('rgba(10,20,30,0.35)');
    expect(scaleAlpha('rgb(10,20,30)', 0.5)).toBe('rgba(10,20,30,0.5)');
    expect(scaleAlpha('#123456', 0.5)).toBe('#123456');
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
        body: {}, querySelectorAll: () => [scene],
        createElement: () => ({ width: 0, height: 0, getContext: () => context, toDataURL: () => `data:image/png;base64,${'A'.repeat(300)}${shots++}` }),
      };
      new Function('window', 'document', 'getComputedStyle', FROST_SNAPSHOT_SCRIPT)(win, doc, () => ({ opacity: '1', display: 'block', visibility: 'visible' }));
      const frame = (draw = () => {}) => {
        win.requestAnimationFrame(draw);
        const run = frames;
        frames = [];
        run.forEach((cb) => cb(0));
      };
      return { posted, host, look, frame };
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
      jest.advanceTimersByTime(4000);
      frame();
      expect(posted).toHaveLength(1);
    });
  });
});
