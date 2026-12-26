import {
  CLEARLY_MORE_AUDIO, largestStoredBytes, linkedStoredBytes, strandedRecordingStep,
} from '../../libs/stage-recording-keep';

// The phone's recording files are the only copy of what it recorded until its
// own upload goes through. Nothing else may talk it into deleting them.

const base = { gone: false, ended: true, mine: true, filed: false, phoneBytes: 8_000_000, storedBytes: null };

it('sends the recording when the stage is over and nothing is filed', () => {
  expect(strandedRecordingStep(base)).toBe('upload');
});

it('keeps the files while the stage is still on the air', () => {
  expect(strandedRecordingStep({ ...base, ended: false })).toBe('keep');
});

it('keeps the files for the account that hosted', () => {
  expect(strandedRecordingStep({ ...base, mine: false })).toBe('keep');
  expect(strandedRecordingStep({ ...base, mine: false, filed: true, storedBytes: 964 })).toBe('keep');
});

it('sets the files aside when the stage was deleted', () => {
  expect(strandedRecordingStep({ ...base, gone: true, ended: false, mine: false })).toBe('setAside');
});

it('replaces a scrap filed from another device with the whole stage', () => {
  // A 21 minute stage on the phone, three silent seconds filed from a browser.
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 2_422 })).toBe('upload');
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 0 })).toBe('upload');
});

it('never lets go on the word of a filed recording alone', () => {
  // About the same audio is filed already: the upload went through and the
  // app closed before it could tidy up.
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 8_000_000 })).toBe('keep');
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 8_000_000 / CLEARLY_MORE_AUDIO })).toBe('keep');
  // What is filed could not be read: no way to tell, so nothing is lost.
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: null })).toBe('keep');
});

it('measures what is filed by its biggest file', () => {
  expect(largestStoredBytes([])).toBe(0);
  expect(largestStoredBytes([
    { metadata: { size: 964 } }, { metadata: { size: 2422 } }, { metadata: null }, {},
  ])).toBe(2422);
});

it('goes by the file the stage points at, not one stored beside it', () => {
  const listed = [
    { name: 'recording.webm', metadata: { size: 2422 } },
    { name: 'recording.aac', metadata: { size: 8_000_000 } },
  ];
  expect(linkedStoredBytes(listed, 'https://sb.test/stage-recordings/x/recording.webm?v=1')).toBe(2422);
  expect(linkedStoredBytes(listed, 'https://sb.test/stage-recordings/x/other.m4a')).toBe(8_000_000);
});
