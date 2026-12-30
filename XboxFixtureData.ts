const delay = () => new Promise(resolve => setTimeout(resolve, 320));
const pending = () => new Promise<never>(() => {});
const file = (name: string, size = 0) => ({ name, type: "file", size });

export const apiClient = {
  async get() {
    const { state } = globalThis.__sample;
    if (state === "checking") return pending();
    await delay();
    if (state === "retry" || state === "limited_ug") throw { status: 429 };
    if (state === "unavailable") throw { status: 503 };
    if (state === "invalid") throw { status: 410 };
    const deviceName = state === "long" ? "Riftn Xbox (Living Room • Upstairs • Very Long Home Entertainment System Name)" : "Riftn Xbox";
    return { deviceName, expiresAt: new Date(Date.now() + 180000).toISOString() };
  },
  async post() {
    const { state } = globalThis.__sample;
    if (state !== "unknown" && state !== "expired") return pending();
    await delay();
    throw { status: state === "expired" ? 410 : 503 };
  },
};

export function fixturePath() {
  switch (globalThis.__sample.state) {
    case "read":
    case "source": return [file("App.xaml.cs", 2100)];
    case "dcc":
    case "binary": return [file("Riftn.png", 27000)];
    default: return [];
  }
}

export async function fixtureFetch() {
  const { state } = globalThis.__sample;
  if (state === "loading" || state === "read") return pending();
  await delay();
  const readme = file("README.md", 1823);
  const rows = state.startsWith("empty") ? [] : state === "docs" ? [readme] : [
    { type: "dir", name: "Assets" }, file("App.xaml.cs", 2100), readme,
    file("Riftn.png", 27000), file("Riftn.Xbox.Sample.Long.Document.Name.for.the.ApplicationManifest.appxmanifest"),
  ];
  return {
    ok: state !== "error",
    json: async () => rows,
    text: async () => "namespace Riftn.Xbox\n{\n    sealed partial class App : Application\n    {\n    }\n}",
  };
}
