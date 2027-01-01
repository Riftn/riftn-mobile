/** Places many people are in at once: one tile each in the activity row, with their faces on it. Same rules as the website. */
import { roomPlace, type GameLobby, type PlaceFace } from "../hooks/useGameLobbies";

export const SQUARE_KEY = "square";
/** Faces on a tile; everyone after that is the +X. */
export const PLACE_FACES = 3;

export interface RoomPlace {
  /** What the row's menu hides it by. */
  key: string;
  name: string;
  people: number;
  max: number;
  faces: PlaceFace[];
  /** Any room of it: the way in. */
  room: GameLobby;
}

const faceOf = (room: GameLobby): PlaceFace => ({ address: room.hostAddress, name: room.host, avatar: room.hostAvatar });

/**
 * Riftn HQ lists everyone inside as a room of their own, and a game room only
 * its host. Each floor or room with company becomes one place. Someone alone
 * in a room keeps the usual tile, with their own face and name.
 */
export function gatherRooms(rooms: GameLobby[], allowed: (address: string) => boolean): { places: RoomPlace[]; alone: GameLobby[] } {
  const floors = new Map<string, GameLobby[]>();
  for (const room of rooms) {
    const code = room.hqFloor ?? room.code;
    floors.set(code, [...(floors.get(code) ?? []), room]);
  }
  const places: RoomPlace[] = [], alone: GameLobby[] = [];
  for (const [code, [room, ...others]] of floors) {
    const people = Math.max(room.players, others.length + 1);
    if (people < 2) { alone.push(room); continue; }
    const faces = room.hqFloor ? [room, ...others].map(faceOf) : (room.faces ?? []).filter(face => allowed(face.address));
    places.push({ key: "lobby:" + code, name: roomPlace(room).name, people, max: room.max, faces: faces.length ? faces : [faceOf(room)], room });
  }
  return { places, alone };
}

/** The picture of the square for the time of year: with the fir until Twelfth Night, then in snow until March. */
export function squarePicture(tall = false, now = new Date()) {
  const month = now.getUTCMonth();
  const scene = month === 11 || (month === 0 && now.getUTCDate() < 7) ? "-fir" : month < 2 ? "-snow" : "";
  return `https://riftn.com/square/door${tall ? "-tall" : ""}${scene}.webp`;
}
