import { supabase } from '../../services/supabase';
import { getAccountSummariesByUsernames } from '../../services/user.service';
import { notifyBuildMentions } from '../../libs/build-mentions';

jest.mock('../../services/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../../services/user.service', () => ({ getAccountSummariesByUsernames: jest.fn() }));

const report = {
  featureRequestId: 'request', featureTitle: 'Title', content: '@Alice. @alice @bob @me',
  actorAddress: 'ME', actorUsername: null, actorAvatar: null, isPrivate: false,
};

const query = {
  select: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  maybeSingle: jest.fn(),
  insert: jest.fn().mockReturnThis(),
  setHeader: jest.fn().mockReturnThis(),
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.from).mockReturnValue(query as never);
  query.maybeSingle.mockResolvedValue({ data: { id: 'request' }, error: null });
  jest.mocked(getAccountSummariesByUsernames).mockResolvedValue(
    ['A', 'a', 'B', 'me'].map(address => ({ address })) as never,
  );
});

it('sends one request alert per distinct tagged wallet and skips the poster', async () => {
  await notifyBuildMentions(report);
  expect(getAccountSummariesByUsernames).toHaveBeenCalledWith(['alice', 'bob', 'me']);
  expect(query.eq).toHaveBeenCalledWith('id', 'request');
  expect(query.eq).toHaveBeenCalledWith('is_private', false);
  expect(supabase.from).toHaveBeenLastCalledWith('custom_notifications');
  expect(query.insert).toHaveBeenCalledWith(['a', 'b'].map(address => expect.objectContaining({
    recipient_address: address, type: 'feature_request_mention', reference_id: 'request',
  })));
});

it('skips commenters already notified by the thread', async () => {
  await notifyBuildMentions({ ...report, skipAddresses: ['a', 'B'] });
  expect(query.insert).not.toHaveBeenCalled();
});

it('never resolves private tags or plain email addresses', async () => {
  await notifyBuildMentions({ ...report, isPrivate: true });
  await notifyBuildMentions({ ...report, content: 'mail@example.org' });
  expect(getAccountSummariesByUsernames).not.toHaveBeenCalled();
  expect(supabase.from).not.toHaveBeenCalled();
});

it('fails closed when the request is no longer public or the check fails', async () => {
  query.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  await notifyBuildMentions(report);
  query.maybeSingle.mockRejectedValueOnce(new Error('offline'));
  await notifyBuildMentions(report);
  expect(query.insert).not.toHaveBeenCalled();
});
