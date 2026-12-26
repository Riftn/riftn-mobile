import React from 'react';
import { act, create } from 'react-test-renderer';
import ContainedFeedImage from '../../components/Home/ContainedFeedImage';
import { useFeedFrameAspect } from '../../hooks/useFeedFrameAspect';
import { useSettledAutoplay } from '../../hooks/useSettledAutoplay';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Platform:{OS:'android'}, View:'View', Text:'Text', useWindowDimensions:()=>({width:390,height:844}), Dimensions:{get:()=>({width:390,height:844}),addEventListener:()=>({remove(){}})} }));
jest.mock('expo-image',()=>({Image:{}}));
jest.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key})}));
jest.mock('../../hooks/useImageAspect',()=>({useImageAspect:()=>({ratio:1,measuredRatio:null,onLoad:jest.fn()})}));
jest.mock('../../hooks/useFeedFrameAspect',()=>({useFeedFrameAspect:jest.fn((_key:string,aspect:number)=>aspect)}));
jest.mock('../../hooks/useSettledAutoplay',()=>({useSettledAutoplay:jest.fn(()=>false)}));
jest.mock('../../libs/perfTrace',()=>({usePerfProbe:jest.fn()}));
jest.mock('../../context/ThemeContext',()=>({useAppTheme:()=>({isMinimal:false})}));
jest.mock('../../components/Home/feedBleed',()=>({useFeedBleed:()=>false}));
jest.mock('../../components/common/SmartImage',()=> 'Image');
jest.mock('../../components/Home/AltTextBadge',()=> 'Badge');

it.each([0.35, 1, 1.8])('centres aspect %s in the full-width photo viewer', aspect => {
 let ui!: ReturnType<typeof create>;
 act(()=>{ui=create(<ContainedFeedImage uri="https://example.com/photo.jpg" width={390} fallbackWidth={390} aspect={aspect} postPage />);});
 const [frame,photo]=ui.root.findAll(n=>String(n.type)==='View');
 expect(frame.props.style.alignItems).toBe('center');
 expect(photo.props.style.width).toBeLessThanOrEqual(frame.props.style.width);
 if(aspect<0.5) expect(photo.props.style.width).toBeLessThan(frame.props.style.width);
 expect(photo.props.style.width/photo.props.style.height).toBeCloseTo(aspect,2);
 act(()=>ui.unmount());
});

it.each([false, true])('holds the Android feed frame and schedules only animated photos (animated=%s)', isAnimated => {
  const uri = 'https://example.com/image';
  let ui!: ReturnType<typeof create>;
  act(() => { ui = create(<ContainedFeedImage uri={uri} fallbackWidth={390} aspect={1.5} />); });
  expect(useFeedFrameAspect).toHaveBeenLastCalledWith('image:' + uri, 1.5, true, true, 1.5, true);
  expect(useSettledAutoplay).toHaveBeenLastCalledWith(false, uri, 400, true);
  const photo = ui.root.find(node => String(node.type) === 'Image');
  expect(photo.props.transition).toBe(0);
  act(() => { photo.props.onLoad({source:{isAnimated}}); });
  expect(useSettledAutoplay).toHaveBeenLastCalledWith(isAnimated, uri, 400, true);
  act(() => ui.unmount());
});

it('lets the column size a single feed photo, whatever width was guessed', () => {
  let ui!: ReturnType<typeof create>;
  act(() => { ui = create(<ContainedFeedImage uri="https://example.com/wide.jpg" fallbackWidth={390} aspect={1.5} />); });
  const [frame, photo] = ui.root.findAll(node => String(node.type) === 'View');
  expect(frame.props.style).toMatchObject({ width: '100%', aspectRatio: 1.5 });
  expect(frame.props.style.height).toBeUndefined();
  expect(photo.props.style).toMatchObject({ width: '100%', height: '100%' });
  act(() => ui.unmount());
});

it('fills the column at the height cap for a very tall feed photo', () => {
  let ui!: ReturnType<typeof create>;
  act(() => { ui = create(<ContainedFeedImage uri="https://example.com/tall.jpg" fallbackWidth={390} aspect={0.35} />); });
  const [frame, photo] = ui.root.findAll(node => String(node.type) === 'View');
  expect(frame.props.style.height).toBeCloseTo(844 * 0.55, 1);
  expect(frame.props.style.aspectRatio).toBeUndefined();
  expect(photo.props.style.width).toBe('100%');
  act(() => ui.unmount());
});

it('preserves the leading alignment for ordinary feed images', () => {
  let ui!: ReturnType<typeof create>;
  act(() => {
    ui = create(<ContainedFeedImage uri="https://example.com/feed.jpg" width={390} fallbackWidth={390} aspect={0.35} />);
  });
  const frame = ui.root.findAll(node => String(node.type) === 'View')[0];
  expect(frame.props.style.alignItems).toBe('flex-start');
  expect(useFeedFrameAspect).toHaveBeenLastCalledWith('image:https://example.com/feed.jpg', 0.35, true, true, 0.35, true);
  act(() => ui.unmount());
});
