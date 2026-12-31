import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
jest.mock("../../components/common/PageContentSkeleton", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/ui/LoadErrorState", () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => {
  const R = require('react');
  return {
    View: 'View',
    Text: 'Text',
    TouchableOpacity: 'TouchableOpacity',
    StyleSheet: { create: (styles: unknown) => styles },
    FlatList: ({ data, renderItem, keyExtractor }: any) =>
      R.createElement(R.Fragment, null, data.map((item: any, index: number) =>
        R.createElement(R.Fragment, { key: keyExtractor(item) }, renderItem({ item, index })))),
  };
});
jest.mock('react-native-gesture-handler', () => ({ GestureDetector: 'GestureDetector' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../components/Music/SectionHeader', () => 'SectionHeader');
jest.mock('../../components/Stages/StageMiniPlayer', () => 'StageMiniPlayer');
jest.mock('../../libs/tab-bar-presence', () => ({ useOwnTabBarCount: () => 0 }));
jest.mock('../../components/Stages/StageCoverArt', () => 'StageCoverArt');
jest.mock('../../hooks/useStages', () => ({ useStagesFailed: () => false, useStagesLoading: () => false }));
jest.mock('../../context/StageContext', () => ({ useStages: () => mockStage }));
jest.mock('../../context/PagerGestureContext', () => ({ useHorizontalScrollGuard: () => null }));
jest.mock('../../hooks/useKidsMode', () => ({ useKidsMode: () => ({ isKidsMode: false }) }));
jest.mock('../../libs/misc', () => ({
  getAvatarUrl: () => '',
  storedAvatarSources: () => ({ uri: null, fallbackUri: null }),
}));

import StagesCarousel from '../../components/Music/StagesCarousel';
import StageNavFallback from '../../components/Stages/StageNavFallback';

const root = join(__dirname, '..', '..');
const readSource = (...path: string[]) => readFileSync(join(root, ...path), 'utf8').replace(/\r\n/g, '\n');
const between = (source: string, start: string, end: string) => {
  const from = source.indexOf(start);
  expect(from).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
};

const mockStage = {
  liveSpaces: [{ id: 'room-a', title: 'A' }, { id: 'room-b', title: 'B' }],
  currentSpace: null as null | { id: string },
  openModal: jest.fn(),
  joinSpace: jest.fn(),
  guestListenSpace: jest.fn(),
};

describe('Music feed stage cards', () => {
  let tree!: ReactTestRenderer;
  const cards = () => tree.root.findAllByType('TouchableOpacity' as any);
  const press = async (index: number) => {
    await act(async () => { cards()[index].props.onPress(); });
  };

  beforeEach(() => {
    mockStage.currentSpace = null;
    mockStage.openModal.mockReset();
    mockStage.joinSpace.mockReset().mockResolvedValue(false);
    mockStage.guestListenSpace.mockReset().mockResolvedValue(false);
    act(() => { tree = create(<StagesCarousel />); });
  });
  afterEach(() => act(() => tree.unmount()));

  it('joins the tapped room and opens it', async () => {
    mockStage.joinSpace.mockResolvedValue(true);
    await press(1);
    expect(mockStage.joinSpace).toHaveBeenCalledWith('room-b');
    expect(mockStage.guestListenSpace).not.toHaveBeenCalled();
    expect(mockStage.openModal).toHaveBeenCalledWith('live');
  });

  it('listens as a guest when it cannot join', async () => {
    mockStage.guestListenSpace.mockResolvedValue(true);
    await press(0);
    expect(mockStage.guestListenSpace).toHaveBeenCalledWith('room-a');
    expect(mockStage.openModal).toHaveBeenCalledWith('live');
  });

  it('falls back to the Stages hub when the room cannot be opened', async () => {
    await press(0);
    expect(mockStage.openModal).toHaveBeenCalledWith('browse');
    expect(mockStage.openModal).not.toHaveBeenCalledWith('live');
  });

  it('shows the room it is already in without joining again', async () => {
    mockStage.currentSpace = { id: 'room-a' };
    // Memoised with no props, so remount rather than update to re-read the stage.
    act(() => tree.unmount());
    act(() => { tree = create(<StagesCarousel />); });
    await press(0);
    expect(mockStage.joinSpace).not.toHaveBeenCalled();
    expect(mockStage.openModal).toHaveBeenCalledWith('live');
  });

  it('ignores a second tap while the first join is in flight', async () => {
    let finish!: (ok: boolean) => void;
    mockStage.joinSpace.mockReturnValue(new Promise<boolean>((resolve) => { finish = resolve; }));
    await act(async () => {
      cards()[0].props.onPress();
      cards()[0].props.onPress();
    });
    expect(mockStage.joinSpace).toHaveBeenCalledTimes(1);
    await act(async () => { finish(true); });
    expect(mockStage.openModal).toHaveBeenCalledTimes(1);
  });

  it('keeps See all on the Stages hub', () => {
    tree.root.findByType('SectionHeader' as any).props.onSeeAll();
    expect(mockStage.openModal).toHaveBeenCalledWith('browse');
    expect(mockStage.joinSpace).not.toHaveBeenCalled();
  });
});

describe('minimised stage chip on pushed screens', () => {
  const render = (name: string) => {
    const navigationRef = { getCurrentRoute: () => ({ name }), addListener: () => () => {} };
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<StageNavFallback navigationRef={navigationRef} />); });
    const json = tree.toJSON() as any;
    act(() => tree.unmount());
    return json;
  };

  it('stays off screens whose composer sits where the chip would', () => {
    expect(render('Chat')).toBeNull();
    expect(render('LiveChat')).toBeNull();
    expect(render('FeedDetail')).toBeNull();
    expect(render('Home')).toBeNull();
  });

  it('leaves pages with a bottom bar to the chip in that bar', () => {
    expect(render('Leaderboard')).toBeNull();
    expect(render('FeatureRequests')).toBeNull();
  });

  it('shows on pushed screens without a bar, clear of the screen edge', () => {
    const chip = render('StageRecording');
    expect(chip).not.toBeNull();
    expect(chip.props.style).toMatchObject({ position: 'absolute', right: 16, bottom: 24 + 12 });
  });

  it('waits for the navigator instead of asking a ref that is not ready', () => {
    const getCurrentRoute = jest.fn(() => ({ name: 'Leaderboard' }));
    const navigationRef = { isReady: () => false, getCurrentRoute, addListener: () => () => {} };
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<StageNavFallback navigationRef={navigationRef} />); });
    expect(tree.toJSON()).toBeNull();
    expect(getCurrentRoute).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });
});

describe('Go Live without camera permission', () => {
  const source = readSource('screens', 'LiveProducerScreen.tsx');
  const overlay = between(source, '{/* Permission overlay', '{/* Overlay container */}');

  it('skips camera permission for games and encoders', () => {
    expect(overlay).toContain('{streamChecked && previewRequested && cameraEnabled && !onScreen && !externalMode && !permission?.granted ? (');
    expect(source).toContain('if (cameraEnabled && permission?.status === "undetermined")');
    expect(source).toContain('onGameReady={onScreen ? onStart : undefined}');
    expect(source).toContain('onScreenShareEnded={onScreen ? stopGame : handleScreenShareEnded}');
    // A stream already on air from other software never mounts the camera.
    expect(source).toContain('mountPublisher && streamChecked && !externalMode && (onScreen ? gameRequested : canPreview) ? (');
  });

  it('captures only picked devices, through the post screen, preview, permission refusal and fallback', () => {
    expect(source).toContain('cameraOn = false, micOn = false,');
    expect(source).toContain('[cameraEnabled, setCameraEnabled] = useState(!onScreen && cameraOn)');
    expect(source).toContain('[micEnabled, setMicEnabled] = useState(micOn)');
    expect(source).toContain('[previewRequested, setPreviewRequested] = useState(!!autoStart)');
    expect(source).toContain('previewRequested && hasInput && (!cameraEnabled || !choosingDevices || permission?.granted)');
    expect(overlay).toContain('onPress={toggleCamera}');
    const publisher = readSource('components', 'LiveProducer', 'WebRTCPublisher.tsx');
    expect(publisher).toContain('if (video) kinds.push("camera")');
    expect(publisher).toContain('if (audio) kinds.push("microphone")');
    expect(publisher).toContain('video: cameraOff ? false : cameraVideo(facing)');
    expect(publisher).toContain('video: true, audio: !micMuted');
    expect(publisher).toContain('if (cameraOffRef.current || !local');
  });

  it('gives the overlay its own way out that never ends a broadcast unconfirmed', () => {
    expect(overlay).toContain('onPress={closeFromPermission}');
    expect(overlay).toContain('t("common.goBack")');
    const close = between(source, 'const closeFromPermission = useCallback(', '}, [stage, openEndConfirm, requestClose]);');
    expect(close).toContain('if (stage === "starting" || stage === "live" || stage === "ending") openEndConfirm();');
    expect(close).toContain('else requestClose();');
  });
});

describe('live stage modal in long languages', () => {
  const source = readSource('components', 'Stages', 'LiveStageModal.tsx');

  it('wraps the guest controls instead of pushing them off both edges', () => {
    const controls = between(source, '{/* Controls', '{canSpeak && (');
    expect(controls).toContain('flexWrap: "wrap"');
    const guest = between(source, '{isGuest && (', '{isListenerRole && (');
    expect(guest).toContain('minHeight: STAGE_KEY');
    expect(guest).not.toMatch(/\bheight: STAGE_KEY/);
    expect(guest).toContain('flexShrink: 1');
    expect(guest).toContain('numberOfLines={2}');
    expect(guest).toContain('textAlign: "center"');
  });

  it('wraps the live status line under the title', () => {
    expect(source).toContain('flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", marginTop: 6, columnGap: 8, rowGap: 4');
  });
});

describe('live stage room chat and layout', () => {
  const source = readSource('components', 'Stages', 'LiveStageModal.tsx');
  const chat = readSource('hooks', 'useTvChat.ts');
  const transcript = readSource('components', 'Stages', 'StageTranscriptSheet.tsx');

  it('gives listeners the same stage chat as web', () => {
    expect(source).toContain('table: "stage_chat_messages"');
    expect(source).toContain('column: "space_id"');
    expect(source).toContain('hostWallet: currentSpace.host_wallet_address');
    expect(chat).toContain('isHost ? base.eq(column, channelId) : base.eq("wallet_address", walletAddress.toLowerCase())');
  });

  it('keeps the header below the status bar with real insets', () => {
    expect(source).not.toContain('<SafeAreaView');
    expect(source).toContain('paddingTop: insets.top, paddingBottom: insets.bottom');
  });

  it('opens the transcript at a real height instead of a strip', () => {
    expect(transcript).toContain('maxHeight="90%" panelHeight="90%"');
  });
});
