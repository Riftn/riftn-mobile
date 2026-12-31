import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('DeSo import entry on native migration', () => {
  it('opens the exact official Riftn web migration and not an embedded credential form', () => {
    const source = readFileSync(resolve(__dirname, '../../screens/MigrateScreen.tsx'), 'utf8');
    expect(source).toContain("WebBrowser.openBrowserAsync('https://riftn.com/migrate-youtube?source=deso')");
    expect(source).toContain("t('migrate.deso.title'");
    expect(source).not.toContain('encryptedSeedHex');
  });
});
