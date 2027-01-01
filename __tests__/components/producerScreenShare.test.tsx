import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ProducerBottomBar from '../../components/LiveProducer/ProducerBottomBar';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', Image: 'Image' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ui/cut-icons', () => ({ X: 'X', Radio: 'Radio', Video: 'Video', VideoOff: 'VideoOff', Mic: 'Mic', MicOff: 'MicOff' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('lucide-react-native/dist/esm/icons/server', () => 'Server');
jest.mock('lucide-react-native/dist/esm/icons/palette', () => 'Palette');
jest.mock('lucide-react-native/dist/esm/icons/clapperboard', () => 'Clapperboard');
jest.mock('lucide-react-native/dist/esm/icons/screen-share', () => 'ScreenShare');
jest.mock('lucide-react-native/dist/esm/icons/ellipsis', () => 'Ellipsis');
jest.mock('lucide-react-native/dist/esm/icons/message-circle', () => 'MessageCircle');
jest.mock('lucide-react-native/dist/esm/icons/shopping-bag', () => 'ShoppingBag');
jest.mock('../../components/Settings/SettingsPrimitives', () => ({ SettingsToggleRow: 'Toggle' }));
jest.mock('../../components/ui/GlassModal', () => ({ visible, children }: { visible: boolean; children: unknown }) => visible ? children : null);
jest.mock('../../components/ui/SheetRow', () => 'SheetRow');
jest.mock('../../components/ui/SheetTitle', () => 'SheetTitle');

it('shows where to share before a camera stream and enables the control only once live', () => {
  const toggle = jest.fn();
  const props = { onStart: jest.fn(), onEnd: jest.fn(), micMuted: false, cameraOff: false,
    onToggleMic: jest.fn(), onToggleCamera: jest.fn(), onFlipCamera: jest.fn(), externalMode: false,
    onToggleExternal: jest.fn(), onToggleScreenShare: toggle };
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProducerBottomBar {...props} stage="ready" />); });
  const control = () => tree.root.findAllByProps({ onPress: toggle })[0];
  expect(control().props.disabled).toBe(true);
  expect(control().findByType('Text' as any).props.children).toContain('live.screenShare.start');
  act(() => { tree.update(<ProducerBottomBar {...props} stage="live" />); });
  expect(control().props.disabled).toBe(false);
  expect(control().findByType('Text' as any).props.children).toBe('live.screenShare.start');
  act(() => control().props.onPress());
  expect(toggle).toHaveBeenCalledTimes(1);
  act(() => { tree.update(<ProducerBottomBar {...props} stage="live" screenSharing />); });
  expect(control().findByType('Text' as any).props.children).toBe('live.screenShare.stop');
  act(() => { tree.update(<ProducerBottomBar {...props} stage="ended" />); });
  expect(control()).toBeUndefined();
  act(() => { tree.update(<ProducerBottomBar {...props} stage="ready" onToggleScreenShare={undefined} />); });
  expect(tree.root.findAllByType('ScreenShare' as any)).toHaveLength(0);
  act(() => tree.unmount());
});

it('offers only screen sharing for game launches with a system microphone', () => {
  const props = { onStart: jest.fn(), onEnd: jest.fn(), micMuted: false, cameraOff: false,
    onToggleMic: jest.fn(), onToggleCamera: jest.fn(), onFlipCamera: jest.fn(), externalMode: false,
    onToggleExternal: jest.fn() };
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProducerBottomBar {...props} stage="ready" screenOnly systemMic />); });
  const buttons = tree.root.findAllByType('TouchableOpacity' as any);
  expect(buttons).toHaveLength(1);
  expect(buttons[0].findByType('Text' as any).props.children).toBe('live.screenShare.start');
  act(() => buttons[0].props.onPress());
  expect(props.onStart).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it('puts screen sharing under More in the slim live row', () => {
  const toggle = jest.fn();
  const props = { onStart: jest.fn(), onEnd: jest.fn(), micMuted: false, cameraOff: false,
    onToggleMic: jest.fn(), onToggleCamera: jest.fn(), onFlipCamera: jest.fn(), externalMode: false,
    onToggleExternal: jest.fn(), onToggleScreenShare: toggle };
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProducerBottomBar {...props} stage="live" compact />); });
  expect(tree.root.findAllByType('ScreenShare' as any)).toHaveLength(0);
  const more = () => tree.root.findByProps({ accessibilityLabel: 'live.moreTools' });
  act(() => more().props.onPress());
  act(() => tree.root.findByProps({ label: 'live.screenShare.start' }).props.onPress());
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByType('SheetRow' as any)).toHaveLength(0);
  expect(props.onEnd).not.toHaveBeenCalled();
  act(() => tree.update(<ProducerBottomBar {...props} stage="live" compact monitor />));
  act(() => more().props.onPress());
  act(() => tree.root.findByProps({ label: 'postOptions.endStream' }).props.onPress());
  expect(props.onEnd).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it('allows both devices off in setup and only offers captured devices on air', () => {
  const props = { onStart: jest.fn(), onEnd: jest.fn(), micMuted: true, cameraOff: true,
    onToggleMic: jest.fn(), onToggleCamera: jest.fn(), onFlipCamera: jest.fn(), externalMode: false,
    onToggleExternal: jest.fn() };
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProducerBottomBar {...props} stage="ready" needsInput startDisabled />); });
  expect(tree.root.findByProps({ accessibilityLabel: 'live.unmuteMic' })).toBeDefined();
  expect(tree.root.findByProps({ accessibilityLabel: 'live.cameraOn' })).toBeDefined();
  act(() => tree.root.findAllByType('TouchableOpacity' as any).at(-1)!.props.onPress());
  const preview = jest.fn();
  act(() => { tree.update(<ProducerBottomBar {...props} stage="ready" micMuted={false} onPreview={preview} />); });
  const button = tree.root.findAllByType('TouchableOpacity' as any).at(-1)!;
  expect(button.findByType('Text' as any).props.children).toBe('liveStudio.preview');
  act(() => button.props.onPress());
  expect(preview).toHaveBeenCalledTimes(1);
  expect(props.onStart).not.toHaveBeenCalled();
  act(() => { tree.update(<ProducerBottomBar {...props} stage="live" compact micMuted={false} canToggleCamera={false} />); });
  act(() => tree.root.findByProps({ accessibilityLabel: 'live.moreTools' }).props.onPress());
  expect(tree.root.findAllByType('SheetRow' as any).map(row => row.props.label)).toEqual(['live.muteMic']);
  expect(tree.root.findAllByProps({ onPress: props.onFlipCamera })).toHaveLength(0);
  act(() => tree.unmount());
});

it('keeps guest controls beside chat, with shop and chat settings in More', () => {
  const shop = jest.fn();
  const chat = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProducerBottomBar stage="live" compact onStart={jest.fn()} onEnd={jest.fn()}
    micMuted={false} cameraOff={false} onToggleMic={jest.fn()} onToggleCamera={jest.fn()}
    onFlipCamera={jest.fn()} externalMode={false} onToggleExternal={jest.fn()}
    coHost={<React.Fragment>Guests</React.Fragment>} onOpenShop={shop}
    liveChat={{ enabled: true, updating: false, toggle: chat }} />); });
  expect(JSON.stringify(tree.toJSON())).toContain('Guests');
  expect(tree.root.findAllByProps({ label: 'live.shopTitle' })).toHaveLength(0);
  act(() => tree.root.findByProps({ accessibilityLabel: 'live.moreTools' }).props.onPress());
  act(() => tree.root.findByProps({ label: 'liveStudio.groups.chat' }).props.onValueChange(false));
  expect(chat).toHaveBeenCalledTimes(1);
  act(() => tree.root.findByProps({ label: 'live.shopTitle' }).props.onPress());
  expect(shop).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByProps({ label: 'liveStudio.groups.chat' })).toHaveLength(0);
  act(() => tree.unmount());
});
