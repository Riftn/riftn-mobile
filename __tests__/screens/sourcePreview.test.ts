import { canPreview, isReadmeOnly } from "../../screens/sourcePreview";

describe("Riftn Git source previews", () => {
  it("only calls a loaded README-only listing documentation", () => {
    const readme = { name: "README.md", type: "file" };
    expect(isReadmeOnly()).toBe(false);
    expect(isReadmeOnly([])).toBe(false);
    expect(isReadmeOnly([readme])).toBe(true);
    expect(isReadmeOnly([readme, { name: "App.xaml.cs", type: "file" }])).toBe(false);
    expect(isReadmeOnly([{ name: "src", type: "dir" }])).toBe(false);
  });

  it("opens Xbox, TV, mobile and web source within the same size limit", () => {
    for (const name of ["App.xaml", "App.xaml.cs", "Package.appxmanifest", "Riftn.Xbox.csproj",
      "Artwork.targets", "Resources.resw", "Verify.ps1", "App.tsx", "remote.web.ts", "Screen.kt", "Widget.swift"]) {
      expect(canPreview(name, 256000)).toBe(true);
      expect(canPreview(name, 256001)).toBe(false);
    }
    for (const name of ["App.cs.exe", "game.appx", "signing.pfx", "Riftn.png"]) {
      expect(canPreview(name, 100)).toBe(false);
    }
    expect(canPreview("App.xaml", NaN)).toBe(false);
  });
});
