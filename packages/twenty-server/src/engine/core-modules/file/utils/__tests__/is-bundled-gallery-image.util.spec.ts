import { isBundledGalleryImage } from 'src/engine/core-modules/file/utils/is-bundled-gallery-image.util';

describe('isBundledGalleryImage', () => {
  const lastContact = '66a504cc-0a75-410e-a43f-cdeae1db1522';

  it.each(['public/gallery/cover.png', 'gallery/cover.png', 'public\\gallery\\cover.png', '/gallery/cover.png'])(
    'blocks only the registered promotional path %s for its owner',
    (path) => {
      expect(isBundledGalleryImage(lastContact, path)).toBe(true);
      expect(isBundledGalleryImage('another-app', path)).toBe(false);
    },
  );

  it('keeps logos and unrelated public assets available', () => {
    expect(isBundledGalleryImage(lastContact, 'public/logo.png')).toBe(false);
    expect(isBundledGalleryImage(lastContact, 'public/gallery/other.png')).toBe(
      false,
    );
  });
});
