// @ts-nocheck
import React from 'react';
import { toast } from 'sonner-native';
import GlassToast, { GlassToastProps } from '../components/ui/GlassToast';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { clearAppCaches, freeAsyncStorageSpace, isStorageFullError } from './storage-full';
import { friendlyErrorText, isNetworkFailure, networkFriendlyText } from './friendly-error';

// Normalize unknown error shapes to a string message
function extractMessage(err: unknown): string {
  if (!err) return _translateCopy('copy.27c2ccd962c2', { defaultValue: 'Unknown error' });
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || _translateCopy('copy.54a0e8c17ebb', { defaultValue: 'Error' });
  // API error objects
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String(err.message);
  }
  try { 
    return JSON.stringify(err); 
  } catch { 
    return _translateCopy('copy.d24c41ae530a', { defaultValue: 'Unexpected error' }); 
  }
}

// Extended options that include GlassToast-specific props
interface ToastOptions extends Omit<Parameters<typeof toast>[1], 'description'> {
  description?: string;
  actionLabel?: string;
  actionIcon?: GlassToastProps['actionIcon'];
  onActionPress?: () => void;
  dismissible?: boolean; // Whether to show close button
  /**
   * How long the toast stays up, ms. Never Infinity: every toast has to go
   * away on its own (a toast that waits for a tap reads as the app stuck).
   *
   * Declared explicitly because the omitted base type does not carry it, yet
   * it is passed through to sonner and honoured — toastPromise has relied on
   * that since it was written, and only got away with it because a spread in
   * the same literal suppresses excess-property checking. Anything longer than
   * a glance needs it: an explanation nobody can finish reading is not one.
   */
  duration?: number;
}

// Create a glass toast with proper prop handling
const createGlassToast = (
  type: any,
  message: string,
  options?: ToastOptions
) => {
  const { description, actionLabel, actionIcon, onActionPress, dismissible = true, ...sonnerOpts } = options || {};
  // Never put a raw system error in front of someone ("TypeError: Network
  // request failed"): connection failures read as one translated line.
  const plain = type === 'error' || type === 'warning';

  return toast.custom(
    React.createElement(GlassToast, {
      title: plain ? friendlyErrorText(message) : message,
      type,
      description: plain && description ? friendlyErrorText(description) : description,
      actionLabel,
      actionIcon,
      onActionPress,
      onClose: dismissible ? () => toast.dismiss(sonnerOpts.id) : undefined,
    }),
    sonnerOpts
  );
};

// Base toast function
export const toastInfo = (message: string, options?: ToastOptions) => {
  return createGlassToast('info', message, options);
};

// Success toast
export const toastSuccess = (message: string, options?: ToastOptions) => {
  return createGlassToast('success', message, options);
};

// Error toast with better error handling
export const toastError = (
  error: unknown, 
  fallback = _translateCopy('copy.ab827e3fe17d', { defaultValue: 'Something went wrong' }), 
  options?: ToastOptions
) => {
  const message =
    error === null || error === undefined
      ? fallback
      : isNetworkFailure(error)
        ? networkFriendlyText()
        : (extractMessage(error) || fallback);
  if (error?.code === 'E_PICKER_CANCELLED' || /^user cancel(?:l)?ed image selection[.!]?$/i.test(message)) {
    return toastInfo(_translateCopy('profile.photoSelectionCancelled', {
      fallbackLng: false,
      defaultValue: '$t(dm.photo) · $t(planned.cancelled)',
    }), options);
  }
  // Never show "database or disk is full (code 13 SQLITE_FULL)". Free what we
  // can straight away and offer the rest behind one button.
  if (isStorageFullError(message)) {
    freeAsyncStorageSpace().catch(() => {});
    return createGlassToast('error', _translateCopy('auth.storageFull', {
      defaultValue: 'Your phone is out of space. Free up some storage, then try again.',
    }), {
      duration: 8000,
      actionLabel: _translateCopy('settings.clearCache', { defaultValue: 'Clear cache' }),
      onActionPress: () => {
        clearAppCaches()
          .then(() => toastSuccess(_translateCopy('settings.cacheCleared', { defaultValue: 'Cache cleared. Try again.' })))
          .catch(() => {});
      },
      ...options,
    });
  }
  return createGlassToast('error', message, options);
};

// Warning toast
export const toastWarning = (message: string, options?: ToastOptions) => {
  return createGlassToast('warning', message, options);
};

// Loading toast (usually not dismissible by default)
export const toastLoading = (message: string, options?: Omit<ToastOptions, 'dismissible'> & { dismissible?: boolean }) => {
  return createGlassToast('loading', message, { dismissible: false, ...options });
};

// Promise toast with proper lifecycle management
export const toastPromise = <T,>(
  promise: Promise<T>,
  messages: {
    loading: string;
    success: string | ((data: T) => string);
    error?: string | ((error: unknown) => string);
  },
  options?: ToastOptions
) => {
  // Generate a unique ID for this promise toast
  const id = `promise-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  
  // Show loading toast
  createGlassToast('loading', messages.loading, {
    ...options,
    id,
    dismissible: false, // Loading states shouldn't be dismissible
    // Until the promise settles, which replaces it. Capped rather than pinned,
    // so a request that never answers cannot leave it up for good.
    duration: 120_000,
  });

  return promise
    .then((data) => {
      const successMessage = typeof messages.success === 'function' 
        ? messages.success(data) 
        : messages.success;
      
      createGlassToast('success', successMessage, {
        ...options,
        id, // Replace the loading toast
        dismissible: true,
      });
      
      return data;
    })
    .catch((err) => {
      let errorMessage: string;
      
      if (messages.error) {
        errorMessage = typeof messages.error === 'function'
          ? messages.error(err)
          : messages.error;
      } else {
        errorMessage = extractMessage(err);
      }
      
      createGlassToast('error', errorMessage, {
        ...options,
        id, // Replace the loading toast
        dismissible: true,
      });
      
      throw err; // Re-throw to maintain promise chain
    });
};

// Utility functions for common patterns
export const toastWithAction = (
  type: any,
  message: string,
  actionLabel: string,
  onActionPress: () => void,
  options?: Omit<ToastOptions, 'actionLabel' | 'onActionPress'>
) => {
  return createGlassToast(type, message, {
    ...options,
    actionLabel,
    onActionPress,
  });
};

// Toasts replace one another, so a once-only notice marks how long it needs and
// anything that can wait asks first.
let noticeUntil = 0;
export const holdForNotice = (ms: number) => { noticeUntil = Date.now() + ms; };
export const noticeOnScreen = () => Date.now() < noticeUntil;

// Dismiss all toasts
export const dismissAllToasts = () => toast.dismiss();

// Dismiss specific toast
export const dismissToast = (id: string | number) => toast.dismiss(id);

// Default export for backward compatibility
export default {
  info: toastInfo,
  success: toastSuccess,
  error: toastError,
  warning: toastWarning,
  loading: toastLoading,
  promise: toastPromise,
  withAction: toastWithAction,
  dismiss: dismissToast,
  dismissAll: dismissAllToasts,
};
