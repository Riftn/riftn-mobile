import { apiClient } from '../libs/api.client';
import { xhrUploadFormData } from '../libs/xhr-upload';
import { readExperience, type ExperienceEntry } from '../libs/profile-experience';

/**
 * Work experience (backend src/profile-experience). Same calls as web's
 * lib/api/dehub/profile-experience.ts.
 */
export async function saveExperience(list: ExperienceEntry[]): Promise<ExperienceEntry[]> {
  const experience = list.map(({ company, title, start, end, logo, account }) => ({ company, title, start, end, logo, account }));
  const response: any = await apiClient.put('/profile-experience', { experience }, { isAuthRequired: true });
  if (response && response.status === false) throw new Error(response.error || 'Request failed');
  if (response && response.success === false) throw new Error(response.error?.message || response.message || 'Request failed');
  return readExperience(response?.result ?? response?.data?.result ?? response);
}

/** Uploads a logo picked from the gallery; answers with its CDN key. */
export async function uploadExperienceLogo(uri: string): Promise<string> {
  const fd = new FormData();
  const gif = /\.gif($|\?)/i.test(uri);
  // @ts-ignore RN FormData file shape
  fd.append('logo', { uri, name: `logo_${Date.now()}.${gif ? 'gif' : 'jpg'}`, type: gif ? 'image/gif' : 'image/jpeg' } as any);
  // The uploader already hands back the answer's `result`, the key itself.
  const key = await xhrUploadFormData<any>({ endpoint: '/profile-experience/logo', formData: fd, abortRef: { current: false } });
  if (typeof key !== 'string') throw new Error('Upload failed');
  return key;
}
