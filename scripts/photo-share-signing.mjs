// Sets up App Store signing for the photo share extension with the team API key saved on Expo,
// then saves all four target profiles to the managed build credentials.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAM, GROUP, PROJECT } from './inspect-screen-capture-signing-portal.mjs';
import { adoptProfiles, BUNDLES, verifyProfile } from './adopt-screen-capture-profiles.mjs';

const PHOTO = 'io.dehub.mobile.photo-share';
const projectQuery = `query PhotoShareSigning($fullName: String!) {
  app { byFullName(fullName: $fullName) {
    id
    iosAppCredentials {
      appleAppIdentifier { bundleIdentifier }
      iosAppBuildCredentialsList {
        iosDistributionType
        distributionCertificate { developerPortalIdentifier }
        provisioningProfile { developerPortalIdentifier }
      }
      appStoreConnectApiKeyForSubmissions { id issuerIdentifier keyIdentifier }
    }
  } }
}`;
const keyQuery = `query PhotoShareSigningKey($id: ID!) {
  appStoreConnectApiKey { byId(id: $id) { id issuerIdentifier keyIdentifier keyP8 } }
}`;

function graphql(query, variables) {
  const transport = fileURLToPath(new URL('./lookup-screen-capture-profiles.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [transport], { input: JSON.stringify({ query, variables }), encoding: 'utf8', timeout: 40_000, maxBuffer: 2_000_000 });
  if (result.status !== 0 || result.error) throw new Error('managed_credentials_lookup_failed');
  return JSON.parse(result.stdout);
}
const short = error => String(error?.message ?? error).replace(/\s+/g, ' ').slice(0, 400);

async function main() {
  const mode = process.env.PHOTO_SIGNING_MODE ?? 'inspect';
  const report = { mode, steps: [] };
  const step = (name, detail) => { report.steps.push({ name, ...detail }); console.log(`- ${name}: ${JSON.stringify(detail)}`); };
  try {
    const config = JSON.parse(readFileSync('app.json', 'utf8')).expo;
    if (config.extra?.eas?.projectId !== PROJECT) throw new Error('wrong_local_project');
    const require = createRequire(import.meta.url);
    const apple = require(resolve(process.env.RECORDING_SIGNING_TOOLS, 'node_modules/@expo/apple-utils'));

    const app = graphql(projectQuery, { fullName: '@dehubapp/dehubmobile' }).app?.byFullName;
    const appStoreBuild = bundle => (app.iosAppCredentials ?? []).filter(r => r.appleAppIdentifier?.bundleIdentifier === bundle)
      .flatMap(r => r.iosAppBuildCredentialsList ?? []).find(b => b.iosDistributionType === 'APP_STORE');
    const main = (app.iosAppCredentials ?? []).find(r => r.appleAppIdentifier?.bundleIdentifier === BUNDLES[0]);
    const certId = appStoreBuild(BUNDLES[0])?.distributionCertificate?.developerPortalIdentifier;
    const existing = BUNDLES.slice(0, 3).map(bundle => appStoreBuild(bundle)?.provisioningProfile?.developerPortalIdentifier ?? null);
    step('managed_credentials', { certificateFound: Boolean(certId), existingProfiles: existing, photoProfileSaved: appStoreBuild(PHOTO)?.provisioningProfile?.developerPortalIdentifier ?? null });

    const meta = main?.appStoreConnectApiKeyForSubmissions;
    const key = graphql(keyQuery, { id: meta.id }).appStoreConnectApiKey?.byId;
    const token = await apple.Token.sign({ key: key.keyP8, issuerId: key.issuerIdentifier, keyId: key.keyIdentifier, duration: 1200 });
    const context = { token, teamId: TEAM };

    const bundle = await apple.BundleId.findAsync(context, { identifier: PHOTO });
    if (!bundle) throw new Error('photo_bundle_not_registered');
    const capabilities = await bundle.getBundleIdCapabilitiesAsync();
    let group = null, groupLookup = 'ok';
    try {
      const groups = await apple.AppGroup.getAsync(context, { query: { filter: { identifier: GROUP } } });
      group = groups.find(item => item.attributes.identifier === GROUP) ?? null;
    } catch (error) {
      groupLookup = short(error);
    }
    step('portal', { bundleRegistered: true, appGroupsEnabled: capabilities.some(c => c.isType(apple.CapabilityType.APP_GROUP)), groupFound: Boolean(group), groupLookup });

    let profiles = (await bundle.getProfilesAsync()).filter(p => p.attributes.profileType === apple.ProfileType.IOS_APP_STORE && p.attributes.profileState === 'ACTIVE');
    const withGroup = profiles.filter(p => verifyProfile(p.attributes.profileContent, PHOTO, true)?.valid);
    step('photo_profiles', { active: profiles.map(p => p.id), withGroup: withGroup.map(p => p.id) });
    if (mode === 'inspect') return;

    let photoProfile = withGroup[0];
    if (!photoProfile) {
      try {
        if (!group) throw new Error('app group id not readable with the API key');
        await bundle.updateBundleIdCapabilityAsync({ capabilityType: apple.CapabilityType.APP_GROUP, option: apple.CapabilityTypeOption?.ON ?? 'ON', relationships: { appGroups: [group.id] } });
        step('assign_group', { ok: true });
      } catch (error) {
        step('assign_group', { ok: false, error: short(error) });
      }
      for (const old of profiles) {
        try { await apple.Profile.deleteAsync(context, { id: old.id }); step('delete_old_profile', { id: old.id }); } catch (error) { step('delete_old_profile', { id: old.id, error: short(error) }); }
      }
      const created = await apple.Profile.createAsync(context, { bundleId: bundle.id, certificates: [certId], devices: [], name: `Riftn photo share App Store ${new Date().toISOString().slice(0, 10)}`, profileType: apple.ProfileType.IOS_APP_STORE });
      const fresh = await apple.Profile.infoAsync(context, { id: created.id });
      const valid = verifyProfile(fresh.attributes.profileContent, PHOTO, true)?.valid === true;
      step('create_profile', { id: created.id, hasAppGroup: valid });
      if (!valid) throw new Error('photo_profile_missing_app_group');
      photoProfile = fresh;
    }
    if (mode !== 'adopt') return;
    const ids = [...existing, photoProfile.id];
    if (ids.some(id => !id)) throw new Error('existing_profile_ids_missing');
    const adoption = { profiles: [], findings: [] };
    await adoptProfiles({ graphql: async (q, v) => graphql(q, v), apple, ids, mode: 'adopt', report: adoption });
    step('adopt', { managedProfilesVerified: adoption.managedProfilesVerified, profiles: adoption.profiles.map(p => ({ bundle: p.bundleIdentifier, id: p.portalProfileId, updated: p.updated })) });
  } catch (error) {
    report.error = short(error);
    console.log(`FAILED: ${report.error}`);
    process.exitCode = 1;
  } finally {
    writeFileSync('ios-photo-share-signing.json', `${JSON.stringify(report, null, 2)}\n`);
  }
}
await main();
