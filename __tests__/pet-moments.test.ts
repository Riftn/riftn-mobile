jest.mock("../libs", () => ({ apiClient: {} }));
import { petOnAir, queueMoments, type PetMoment } from "../components/Pet/pet-moments";
import { parsePetUpdate, type StreamPet } from "../services/stream-pet.service";

const by = { address: "0xa" };
const fed = (kind: "snack" | "treat" | "meal") => ({ fed: { by, cost: 0, kind, snacks: 1 } });
const kinds = (q: PetMoment[]) => q.map((m) => m.kind);
const pet = { stage: "teen", mood: "happy" } as StreamPet;

describe("pet moments", () => {
  it("plays each earned stage once with enough time for the full Legend scene", () => {
    const queue = queueMoments([], { grew: { from: "egg", to: "legend" } });
    expect(queue.map((_, i) => petOnAir(pet, queue.slice(i)).stage)).toEqual(["baby", "kid", "teen", "grown", "legend"]);
    expect(queue.map(m => m.ms)).toEqual([4700, 5350, 5950, 6600, 8600]);
    expect(queueMoments([], { grew: { from: "kid", to: "kid" } })).toEqual([]);
  });

  it("plays the meal, then the growing up it caused", () => {
    const queue = queueMoments([], { ...fed("meal"), grew: { from: "kid", to: "teen" } });
    expect(kinds(queue)).toEqual(["meal", "grew"]);
    expect(petOnAir(pet, queue).stage).toBe("kid");
    expect(petOnAir(pet, queue.slice(1)).stage).toBe("teen");
  });

  it("keeps an egg an egg until it hatches on screen", () => {
    const queue = queueMoments([], { ...fed("snack"), grew: { from: "egg", to: "baby" } });
    expect(petOnAir(pet, queue)).toMatchObject({ stage: "egg", mood: "egg" });
  });

  it("drops waiting feeds on a busy live, never what is playing or growing up", () => {
    let queue = queueMoments([], fed("meal"));
    const playing = queue[0].id;
    queue = queueMoments(queue, { grew: { from: "kid", to: "teen" } });
    for (let i = 0; i < 6; i++) queue = queueMoments(queue, fed("snack"));
    expect(kinds(queue)).toEqual(["meal", "grew", "snack"]);
    expect(queue[0].id).toBe(playing);
  });

  it("reads updates from older and newer servers", () => {
    expect(parsePetUpdate({ pet: null, fed: { by, cost: 10 } })).toMatchObject({ pet: null, fed: { kind: "snack", snacks: 1 } });
    expect(parsePetUpdate({ grew: { from: "kid", to: "dragon" } }).grew).toBeUndefined();
    expect(parsePetUpdate({ topToday: [{ address: "0xa", snacks: 5 }] }).topToday).toMatchObject([{ snacks: 5 }]);
  });
});
