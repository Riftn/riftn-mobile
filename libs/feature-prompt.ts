export const FEATURE_PROMPT_MAX_LENGTH = 50_000;

/** A linked comment may finish measuring after a drag or mount again on reopen. */
export function requestCommentScroll(reveal: (y: number, height: number) => void) {
  let pending = true;
  return {
    onScrollBeginDrag() { pending = false; },
    onHighlightMeasured(y: number, height: number) {
      if (!pending) return;
      pending = false;
      reveal(y, height);
    },
  };
}

/** Scroll just enough to expose the input frame above the keyboard. */
export function featureInputScrollOffset(current: number, viewport: number, y: number, height: number) {
  const clearance = 8;
  const top = Math.max(0, y - clearance);
  const bottom = y + Math.min(height, Math.max(0, viewport - 2 * clearance)) + clearance;
  return Math.max(0, Math.min(top, Math.max(current, bottom - viewport)));
}

/**
 * How far the board scrolls to show a comment just posted. Nothing when it is
 * already clear of the header and of whatever covers the bottom of the screen.
 */
export function postedCommentShift(y: number, height: number, bottom: number) {
  const top = 130;
  const floor = bottom - 90;
  if (y < top || height > floor - top) return y - top;
  return Math.max(0, y + height - floor);
}

/** Let explicit board commands reach the assistant even when they mention media generation. */
export function isRequestBoardCommand(text: string): boolean {
  return /\b(?:add|post|submit|file|create|log|raise|draft)\s+(?:(?:a|an|this|my|the)\s+)?(?:new\s+)?(?:(?:feature|bug|improvement)\s+)?(?:request|bug report)\b/i.test(text)
    || /\b(?:add|post|submit|file|put|log|report)\b[\s\S]*\b(?:on|to)\s+(?:the\s+)?(?:riftn\s+)?requests(?:\s+(?:board|page))?\b/i.test(text);
}

/** Keep the existing request row contract while accepting one free-form prompt. */
export function featurePromptFields(prompt: string, title = '', device = '') {
  const description = prompt.trim();
  const heading = (title.trim() || description.split(/\r?\n/)[0]).slice(0, 100)
    .replace(/[\uD800-\uDBFF]$/, '');
  return {
    title: heading,
    description: device.trim() ? `${description}\n\nDevice & OS: ${device.trim()}` : description,
  };
}

const BROKEN = /\b(?:bugs?|buggy|broken|glitch\w*|crash\w*|error|stuck|freez\w*|frozen|laggy|(?:please|can you|could you|pls) fix|fix (?:this|it|the)|(?:does ?n[o']?t|is ?n[o']?t|not|stopped|never|won'?t|can(?:no|')t) (?:work|load|open|play|show|sav|updat|send)\w*|(?:is|are|went) missing)\b/i;

/** What a prompt is about when its writer picked nothing. They can change it under Edit. */
export function featurePromptCategory(prompt: string): 'bug_fix' | 'new_feature' {
  return BROKEN.test(prompt.replace(/\u2019/g, "'")) ? 'bug_fix' : 'new_feature';
}

/** Keep wallet-only rows separate from the public lists and their caches. */
export function promptSection(status: string) {
  switch (status) {
    case 'in_progress': return 'shipping';
    case 'completed':
    case 'shipped': return 'shipped';
    case 'declined': return 'declined';
    default: return 'requests';
  }
}
