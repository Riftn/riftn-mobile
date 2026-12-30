import { ReactionFlowQueue, liveReactionType, REACTION_STEP_MS, MAX_ACTIVE, MAX_PENDING, fountainPose, fountainDuration, fountainSize, REACTION_SIZE_OWN, type FountainLane } from '../../libs/live-reaction-flow';

function drain(queue: ReactionFlowQueue) {
  const seen = new Map<string, string>();
  for (let now = 0; queue.busy && now < 120000; now += REACTION_STEP_MS) {
    const particles = queue.tick(now);
    expect(particles.length).toBeLessThanOrEqual(30);
    particles.forEach(item => seen.set(item.id, item.type));
  }
  expect(queue.busy).toBe(false);
  return [...seen.values()];
}

const LANE: FountainLane = { w: 120, h: 400, fromX: 90, fromY: 440 };

describe('live reaction flow', () => {
  it('plays one emoji per reaction, in the order they came', () => {
    const queue = new ReactionFlowQueue();
    queue.enqueue('love');
    queue.enqueue('LIKE');
    expect(queue.tick(0).map(item => item.type)).toEqual(['HEART']);
    expect(drain(queue)).toEqual(['HEART', 'LIKE']);
  });
  it('gives badge holders a small cluster', () => {
    const ordinary = new ReactionFlowQueue();
    const badge = new ReactionFlowQueue();
    ordinary.enqueue('HEART');
    badge.enqueue('HEART', 14);
    expect(drain(ordinary)).toHaveLength(1);
    expect(drain(badge)).toHaveLength(5);
  });
  it('floats one emoji per tap when a fast thumb sends several in one message', () => {
    const several = new ReactionFlowQueue();
    several.enqueue('HEART', 1, 4);
    expect(drain(several)).toHaveLength(4);
    const capped = new ReactionFlowQueue();
    capped.enqueue('HEART', 1, 50);
    expect(drain(capped)).toHaveLength(6);
    const badge = new ReactionFlowQueue();
    badge.enqueue('HEART', 14, 6);
    expect(drain(badge)).toHaveLength(9);
  });
  it('keeps up with a busy room: a burst plays out while it is happening', () => {
    const queue = new ReactionFlowQueue();
    for (let i = 0; i < 21; i++) queue.enqueue(i % 2 ? 'LIKE' : 'HEART');
    let now = 0;
    const seen = new Set<string>();
    for (; now <= 1500; now += REACTION_STEP_MS) queue.tick(now).forEach(item => seen.add(item.id));
    // All 21 are in the air within a second and a half, none still waiting.
    expect(seen.size).toBe(21);
  });
  it('drains rapid heart batches and resets the overflow on a room change', () => {
    const queue = new ReactionFlowQueue();
    for (let i = 0; i < 20; i++) queue.enqueue('HEART', 1, 6);
    expect(drain(queue)).toEqual(Array(120).fill('HEART'));
    for (let i = 0; i < 20; i++) queue.enqueue('LIKE', 1, 6);
    expect(drain(queue)).toHaveLength(120);
    for (let i = 0; i < 20; i++) queue.enqueue('HEART', 14, 6);
    queue.clear();
    expect(queue.busy).toBe(false);
    expect(queue.tick(0)).toEqual([]);
  });
  it('never builds a backlog that outlives the moment', () => {
    const queue = new ReactionFlowQueue();
    for (let i = 0; i < 500; i++) queue.enqueue('HOT');
    expect(drain(queue).length).toBeLessThanOrEqual(MAX_PENDING);
  });
  it('clears pending and flying particles when the room ends or changes', () => {
    const queue = new ReactionFlowQueue();
    queue.enqueue('HOT', 14);
    queue.tick(0);
    queue.clear();
    expect(queue.busy).toBe(false);
    expect(queue.tick(200)).toEqual([]);
  });
  it('rejects unknown reactions and handles malformed badge weights', () => {
    expect(liveReactionType('respect')).toBe('SUPPORT');
    expect(liveReactionType('lol')).toBe('LAUGH');
    expect(liveReactionType('__proto__')).toBeNull();
    const queue = new ReactionFlowQueue();
    queue.enqueue('bad');
    expect(queue.busy).toBe(false);
    queue.enqueue('CRY', NaN);
    expect(drain(queue)).toHaveLength(1);
  });
  it('bursts out of the button, climbs the lane and fades out', () => {
    for (const own of [true, false]) for (let seed = 1; seed <= 40; seed++) {
      const start = fountainPose(seed, own, 0, LANE);
      const swell = fountainPose(seed, own, 0.1, LANE);
      const end = fountainPose(seed, own, 1, LANE);
      expect(Math.abs(start.x)).toBeLessThan(1e-9);
      expect(Math.abs(start.y)).toBeLessThan(1e-9);
      expect(start.opacity).toBe(0);
      expect(swell.scale).toBeGreaterThan(1.1);
      // Ends up the lane, inside its width, and gone.
      expect(end.y).toBeLessThan(-LANE.h * 0.7);
      expect(LANE.fromX + end.x).toBeGreaterThan(0);
      expect(LANE.fromX + end.x).toBeLessThan(LANE.w);
      expect(end.opacity).toBe(0);
    }
  });
  it('draws your own reaction bigger and quicker than the room\'s', () => {
    for (let seed = 1; seed <= 40; seed++) {
      expect(fountainSize(seed, true)).toBe(REACTION_SIZE_OWN);
      expect(fountainSize(seed, false)).toBeLessThan(REACTION_SIZE_OWN);
      expect(fountainDuration(seed, true)).toBeLessThan(fountainDuration(seed, false));
    }
  });
  it('keeps a particle alive for its own climb', () => {
    const queue = new ReactionFlowQueue();
    queue.enqueue('SAD');
    const [first] = queue.tick(0);
    expect(first.expiresAt).toBe(fountainDuration(Number(first.id), false));
    expect(first.own).toBeFalsy();
  });
  it('puts every own tap up at once, one per tap, never more than the lane holds', () => {
    const queue = new ReactionFlowQueue();
    expect(queue.launch('LIKE', 1, 0)).toBe(true);
    expect(queue.tick(0)).toHaveLength(1);
    expect(queue.tick(0)[0].own).toBe(true);
    for (let i = 1; i < 60; i++) queue.launch('LIKE', 1, i * 20);
    const air = queue.tick(60 * 20);
    expect(air).toHaveLength(MAX_ACTIVE);
    // The newest tap is always in the air; the oldest gave way.
    expect(air[air.length - 1].id).toBe('60');
    expect(queue.launch('nonsense', 1, 0)).toBe(false);
  });
  it('lets a badge holder\'s tap trail one more, never a backlog', () => {
    const queue = new ReactionFlowQueue();
    for (let i = 0; i < 50; i++) queue.launch('HEART', 14, i);
    expect(drain(queue).length).toBeLessThanOrEqual(50 + 12);
  });
  it('moves without jumps: place, size, fade and tilt change a little per step', () => {
    for (const own of [true, false]) for (let seed = 1; seed <= 12; seed++) {
      let prev = fountainPose(seed, own, 0, LANE);
      expect(Math.abs(prev.rotate)).toBeLessThan(1e-9);
      for (let i = 1; i <= 1000; i++) {
        const next = fountainPose(seed, own, i / 1000, LANE);
        expect(Math.abs(next.scale - prev.scale)).toBeLessThan(0.05);
        expect(Math.abs(next.opacity - prev.opacity)).toBeLessThan(0.05);
        expect(Math.abs(next.rotate - prev.rotate)).toBeLessThan(2);
        expect(Math.abs(next.x - prev.x)).toBeLessThan(2);
        expect(Math.abs(next.y - prev.y)).toBeLessThan(2.5);
        prev = next;
      }
    }
  });
});
