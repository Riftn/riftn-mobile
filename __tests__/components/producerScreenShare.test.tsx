import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ProducerBottomBar from '../../components/LiveProducer/ProducerBottomBar';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', Image: 'Image' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ui/cut-icons', () => ({ Radio: 'Radio', Video: 'Video', VideoOff: 'VideoOff', Mic: 'Mic', MicOff: 'MicOff' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('lucide-react-native/dist/esm/icons/server', () => 'Server');
jest.mock('lucide-react-native/dist/esm/icons/palette', () => 'Palette');
jest.mock('lucide-react-native/dist/esm/icons/clapperboard', () => 'Clapperboard');
jest.mock('lucide-react-native/dist/esm/icons/screen-share', () => 'ScreenShare');
jest.mock('lucide-react-native/dist/esm/icons/ellipsis', () => 'Ellipsis');
jest.mock('../../components/Settings/SettingsPrimitives', () => ({ SettingsOptionModal: 'SettingsOptionModal' }));
jest.mock('../../assets/web-icons/dehub-island-logo.png', () => 1);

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
  const sheet = () => tree.root.findByType('SettingsOptionModal' as any);
  expect(sheet().props.options.map((o: { value: string }) => o.value)).toContain('screen');
  act(() => sheet().props.onSelect('screen'));
  expect(toggle).toHaveBeenCalledTimes(1);
  act(() => tree.root.findAllByType('TouchableOpacity' as any).at(-1)!.props.onPress());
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
  const sheet = tree.root.findByType('SettingsOptionModal' as any);
  expect(sheet.props.options.map((o: { value: string }) => o.value)).toEqual(['mic']);
  expect(tree.root.findAllByProps({ onPress: props.onFlipCamera })).toHaveLength(0);
  act(() => tree.unmount());
});
