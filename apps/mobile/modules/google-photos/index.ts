import { requireOptionalNativeModule } from 'expo';

interface GooglePhotosModule {
  /**
   * Google's own sign-in sheet, for the Photos Picker's one read-only scope. Resolves with an
   * access token; rejects with code ERR_CANCELLED, ERR_NOT_SET_UP (this build's signing
   * certificate isn't registered with Google) or ERR_AUTH.
   */
  authorizeAsync(): Promise<string>;
  /** Opens Google Photos' picker page, in the Google Photos app where it's installed. */
  openPickerAsync(uri: string): Promise<void>;
}

/** Connecting Google Photos on Android; null on a phone without the module (iOS, for now). */
export const GooglePhotos = requireOptionalNativeModule<GooglePhotosModule>('ArcafoldGooglePhotos');
