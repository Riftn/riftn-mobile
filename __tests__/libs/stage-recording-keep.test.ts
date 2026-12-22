import { CLEARLY_MORE_AUDIO, largestStoredBytes, strandedRecordingStep } from '../../libs/stage-recording-keep';

// The phone's recording files are the only copy of what it recorded until its
// own upload goes through. Nothing else may talk it into deleting them.

const base = { ended: true, mine: true, old: false, filed: false, phoneBytes: 8_000_000, storedBytes: null };

it('sends the recording when the stage is over and nothing is filed', () => {
  expect(strandedRecordingStep(base)).toBe('upload');
});

it('keeps the files while the stage is still on the air', () => {
  expect(strandedRecordingStep({ ...base, ended: false })).toBe('keep');
  expect(strandedRecordingStep({ ...base, ended: false, old: true })).toBe('forget');
});

it('keeps the files for the account that hosted, and lets them go after days', () => {
  expect(strandedRecordingStep({ ...base, mine: false })).toBe('keep');
  expect(strandedRecordingStep({ ...base, mine: false, filed: true, storedBytes: 964 })).toBe('keep');
  expect(strandedRecordingStep({ ...base, mine: false, old: true })).toBe('forget');
});

it('replaces a scrap filed from another device with the whole stage', () => {
  // A 21 minute stage on the phone, three silent seconds filed from a browser.
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 2_422 })).toBe('upload');
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 0 })).toBe('upload');
});

it('never deletes on the word of a filed recording alone', () => {
  // About the same audio is filed already: the upload went through and the
  // app closed before it could tidy up.
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 8_000_000 })).toBe('keep');
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 8_000_000 / CLEARLY_MORE_AUDIO })).toBe('keep');
  // What is filed could not be read: no way to tell, so nothing is lost.
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: null })).toBe('keep');
  expect(strandedRecordingStep({ ...base, filed: true, storedBytes: 8_000_000, old: true })).toBe('forget');
});

it('measures what is filed by its biggest file', () => {
  expect(largestStoredBytes([])).toBe(0);
  expect(largestStoredBytes([
    { metadata: { size: 964 } }, { metadata: { size: 2422 } }, { metadata: null }, {},
  ])).toBe(2422);
});
