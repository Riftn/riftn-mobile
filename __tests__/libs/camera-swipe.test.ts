import { DEFAULT_APP_PREFS } from '../../hooks/useAppPrefs';
import { closeStoryCreator, openStoryCreator, openSwipeCamera, storiesState } from '../../store/stories.store';

test('the Home swipe keeps the menu until someone picks the camera', () => {
  expect(DEFAULT_APP_PREFS.cameraSwipe).toBe(false);
});

test('only the swiped camera offers Go live', () => {
  openSwipeCamera();
  expect(storiesState.creator?.live).toBe(true);
  closeStoryCreator();
  openStoryCreator();
  expect(storiesState.creator?.live).toBeUndefined();
  closeStoryCreator();
});
