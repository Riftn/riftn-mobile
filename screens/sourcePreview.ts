/** Only small text files can be opened in the public client browser. */
export function canPreview(filename: string, size: number): boolean {
  return Number.isSafeInteger(size) && size >= 0 && size <= 256000 &&
    /\.(tsx?|jsx?|json|md|css|html|swift|kt|java|mjs|cjs|xml|gradle|h|cpp|m|mm|rb|txt|scss|yml|yaml|properties|patch|sh|cs|csproj|xaml|appxmanifest|targets|sln|props|resw|ps1)$/i.test(filename);
}

export function isReadmeOnly(rows?: { name: string; type: string }[]): boolean {
  return rows?.length === 1 && rows[0].type === "file" && /^readme\.md$/i.test(rows[0].name);
}
