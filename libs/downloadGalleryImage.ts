import { saveToLibrary } from './assistantMedia';
import { cdnImageSource } from './cdnImage';
import { galleryIndex } from './media-presentation';

/** Resolve the selected slide when the menu action is pressed. True once it is saved. */
export async function downloadGalleryImage(images: string[], galleryKey: string): Promise<boolean> {
  const image = images[Math.min(galleryIndex(galleryKey), images.length - 1)];
  return image ? (await saveToLibrary(cdnImageSource(image), 'image')) === true : false;
}
