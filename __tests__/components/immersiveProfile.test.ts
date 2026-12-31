import { readFileSync } from "fs";

const read = (path: string) => readFileSync(path, "utf8");

it("keeps the Immersive banner 3:1 on both profiles and while they load", () => {
  for (const file of ["components/Profile/ProfileHeader.tsx", "components/UserProfile/UserProfileHeader.tsx"]) {
    expect(read(file)).toContain("immersive ? { aspectRatio: 3 }");
  }
  expect(read("components/UserProfile/UserProfileSkeleton.tsx")).toContain("aspectRatio: 3");
});
