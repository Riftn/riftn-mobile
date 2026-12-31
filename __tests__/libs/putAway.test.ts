import * as fs from "fs";
import * as path from "path";
import { PUT_AWAY } from "../../libs/put-away";

const root = path.join(__dirname, "..", "..");
const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx$/.test(entry.name) ? [path.join(dir, entry.name)] : []);

describe("parts of a page that are kept built but not shown", () => {
  it("are invisible as well as out of the layout", () => {
    // Android draws hidden parts once more while their page closes.
    expect(PUT_AWAY).toEqual({ display: "none", opacity: 0 });
  });

  it("all use the shared style", () => {
    const own = ["components", "screens", "navigation"].flatMap(files)
      .filter(file => /display: ?["']none["']/.test(fs.readFileSync(path.join(root, file), "utf8")));
    expect(own).toEqual([]);
  });
});
