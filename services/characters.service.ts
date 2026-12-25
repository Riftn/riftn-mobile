import { contentTypeForExtension, fileExtension, uploadLocalFileToBucket } from '../libs/storage-upload';
import { withWalletHeader } from '../libs/supabase-wallet-client';
import { supabase } from './supabase';

/** A saved person, mascot or style. The same rows as web's Creator page (user_characters). */
export interface UserCharacter {
  id: string;
  creator_wallet_address: string;
  name: string;
  slug: string;
  description: string;
  reference_image_urls: string[];
  primary_image_url: string | null;
  visibility: 'private' | 'public';
}

export type CharacterInput = Pick<UserCharacter, 'name' | 'description' | 'reference_image_urls' | 'primary_image_url' | 'visibility'>;

export const MAX_CHARACTER_IMAGES = 6;

export function slugifyCharacter(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'character';
}

export function characterCover(character: Pick<UserCharacter, 'primary_image_url' | 'reference_image_urls'>): string | null {
  return character.primary_image_url || character.reference_image_urls[0] || null;
}

/** Name and looks, the way they are written into a prompt. */
export function characterPrompt(character: Pick<UserCharacter, 'name' | 'description'>): string {
  const looks = character.description.trim();
  return looks ? `${character.name} (${looks})` : character.name;
}

/** Your own characters plus every public one. */
export async function listCharacters(wallet: string | null): Promise<UserCharacter[]> {
  const { data, error } = await withWalletHeader(
    supabase.from('user_characters').select('*').order('usage_count', { ascending: false }).order('created_at', { ascending: false }),
    wallet,
  );
  if (error) throw error;
  return (data ?? []) as UserCharacter[];
}

async function freeSlug(wallet: string, name: string): Promise<string> {
  const base = slugifyCharacter(name);
  let slug = base;
  for (let i = 1; i < 12; i++) {
    const { data } = await withWalletHeader(
      supabase.from('user_characters').select('id').eq('creator_wallet_address', wallet).eq('slug', slug).maybeSingle(),
      wallet,
    );
    if (!data) break;
    slug = `${base}-${i}`;
  }
  return slug;
}

export async function saveCharacter(wallet: string, username: string | null, input: CharacterInput, id?: string): Promise<void> {
  const owner = wallet.toLowerCase();
  const { error } = id
    ? await withWalletHeader(supabase.from('user_characters').update(input).eq('id', id), owner)
    : await withWalletHeader(supabase.from('user_characters').insert({
      ...input, slug: await freeSlug(owner, input.name), creator_wallet_address: owner, creator_username: username,
    }), owner);
  if (error) throw error;
}

export async function deleteCharacter(wallet: string, id: string): Promise<void> {
  const { error } = await withWalletHeader(supabase.from('user_characters').delete().eq('id', id), wallet);
  if (error) throw error;
}

export async function uploadCharacterImage(image: { uri: string; fileName?: string | null; mimeType?: string | null }, name: string): Promise<string> {
  const extension = fileExtension(image, 'jpg');
  return uploadLocalFileToBucket({
    bucket: 'ai-media-uploads',
    path: `characters/${slugifyCharacter(name)}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`,
    uri: image.uri,
    contentType: contentTypeForExtension(extension, 'image/jpeg'),
  });
}
