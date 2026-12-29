import env from "./env"

export const TERMS_OF_SERVICE_LINK="https://riftn.com/docs/terms-of-service"
export const PRIVACY_POLICY_LINK="https://riftn.com/docs/privacy"
export const SUPPORT_MAIL="dev@riftn.com"
export const WEBSITE_LINK="https://riftn.com"
/** A creator's OBS browser-source overlay is this plus their overlay token. */
export const OVERLAY_LINK_BASE = "https://riftn.com/overlay/"
export const GOOGLE_PLAY_LINK="https://play.google.com/store/apps/details?id=io.dehub.mobile"
export const APP_STORE_LINK="https://apps.apple.com/app/id6770382811"
export function publicReplyUrl(tokenId: string | number, commentId: string | number): string {
  const reply = encodeURIComponent(String(commentId));
  return WEBSITE_LINK + '/app/post/' + encodeURIComponent(String(tokenId)) + '?c=' + reply + '#comment-' + reply;
}
