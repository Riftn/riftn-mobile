import React from 'react';
import { act, create } from 'react-test-renderer';
import { readFileSync } from 'fs';
import { CameraSideSwitch } from '../../components/Upload/CameraSideSwitch';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('picks the back camera and shows which one is on', () => {
  const onChange = jest.fn();
  let tree: any;
  act(() => { tree = create(<CameraSideSwitch value="front" onChange={onChange} />); });
  const [front, back] = tree.root.findAll((n: any) => n.props.accessibilityRole === 'radio' && n.props.onPress);
  expect(front.props.accessibilityState).toEqual({ selected: true });
  act(() => back.props.onPress());
  expect(onChange).toHaveBeenCalledWith('back');
});

it('opens the live on the camera picked on the post screen', () => {
  expect(readFileSync('hooks/useUploadLive.ts', 'utf8')).toContain('cameraSide: p.settings.cameraSide');
  expect(readFileSync('screens/LiveProducerScreen.tsx', 'utf8')).toContain('useState<"front" | "back">(cameraSide)');
});
