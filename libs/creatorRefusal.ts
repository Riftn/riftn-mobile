import i18n from '../i18n';

/** Why a model turned a job down. The same list the server and the site use. */
export type RefusedReason = 'picture-unreadable' | 'picture-too-small' | 'picture-too-large' | 'not-allowed' | 'refused';

const TYPES: Record<string, RefusedReason> = {
  image_load_error: 'picture-unreadable',
  unsupported_image_format: 'picture-unreadable',
  file_download_error: 'picture-unreadable',
  image_too_small: 'picture-too-small',
  image_too_large: 'picture-too-large',
  file_too_large: 'picture-too-large',
  content_policy_violation: 'not-allowed',
};

/** A refusal that reached us as a failed check. Null for everything that is worth asking about again. */
export function refusalIn(error: unknown): RefusedReason | null {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (!/\bresult error \((?:400|413|415|422)\)/.test(message)) return null;
  return TYPES[/"type"\s*:\s*"(\w+)"/.exec(message)?.[1] ?? ''] ?? 'refused';
}

function reasonText(reason: string | undefined): string | null {
  switch (reason) {
    case 'picture-unreadable': return i18n.t('creator.refusedUnreadable', { defaultValue: 'The model could not read this picture. Try a JPG or PNG' });
    case 'picture-too-small': return i18n.t('creator.refusedTooSmall', { defaultValue: 'This picture is too small for the model. Try a bigger one' });
    case 'picture-too-large': return i18n.t('creator.refusedTooLarge', { defaultValue: 'This picture is too big for the model. Try a smaller one' });
    case 'not-allowed': return i18n.t('creator.refusedNotAllowed', { defaultValue: "The model's safety rules blocked this one. Try other words or another picture" });
    case 'refused': return i18n.t('creator.refusedOther', { defaultValue: 'The model could not make this one. Try again, or pick another model' });
    default: return null;
  }
}

/** What a failed job says: why, and that the tokens are back once the server has returned them. */
export function failedJobText(job: { reason?: string; error?: string; paymentRestored?: boolean }): string {
  const why = (reasonText(job.reason) ?? job.error)?.replace(/[.\s]+$/, '');
  if (job.paymentRestored) {
    return why
      ? i18n.t('creator.failedTokensBack', { why, defaultValue: '{{why}}. Your tokens are back.', interpolation: { escapeValue: false } })
      : i18n.t('creator.renderFailedTokensBack', { defaultValue: 'The render failed. Your tokens are back.' });
  }
  return why ? `${why}.` : i18n.t('creator.studioGenerationFailed', { defaultValue: 'Generation failed.' });
}
