// Exact legacy paths for already installed applications. A directory-wide
// rule would also hide unrelated workspace and third-party application assets.
const galleryPaths = new Map<string, Set<string>>([
  // document-generator
  [
    '10812367-41ef-42a3-814b-ee12d69bb88c',
    new Set([
      'public/gallery/01-template-editor.png',
      'public/gallery/02-command-menu.png',
      'public/gallery/03-documents.png',
      'public/gallery/04-generated-document.png',
    ]),
  ],
  // call-recorder
  [
    '8da4b8b5-5edf-4880-b51f-ab6e679ec617',
    new Set(['public/gallery/call-recorder-cover.png']),
  ],
  // fathom
  [
    'c5fb24b3-15b0-48fb-a9b5-f182ba231e6c',
    new Set([
      'public/gallery/fathom-cover-image-1.png',
      'public/gallery/fathom-cover-image-2.png',
    ]),
  ],
  // fireflies
  [
    '97d24431-ebc7-4156-9705-b6900e73edc8',
    new Set([
      'public/gallery/fireflies-cover-image-1.png',
      'public/gallery/fireflies-cover-image-2.png',
    ]),
  ],
  // granola
  [
    'ffcc3979-0ee6-4d7d-912b-c12997d9f0f4',
    new Set([
      'public/gallery/granola-cover-image-1.png',
      'public/gallery/granola-cover-image-2.png',
    ]),
  ],
  // last-contact
  [
    '66a504cc-0a75-410e-a43f-cdeae1db1522',
    new Set(['public/gallery/cover.png']),
  ],
  // linear
  [
    '6f4e7c2a-3d8e-4a91-b2cf-9e0b8d5f4a2e',
    new Set([
      'public/gallery/command-menu-item-1.png',
      'public/gallery/command-menu-item-2.png',
      'public/gallery/command-menu-item-3.png',
      'public/gallery/command-menu-item-4.png',
    ]),
  ],
  // people-data-labs
  [
    '4a1178c1-3535-4a47-b592-231d3216b36f',
    new Set(['public/gallery/cover.png']),
  ],
  // slack
  [
    'a8c47f21-3b9e-4d2a-8f61-9c0e7d4a2b51',
    new Set(['public/gallery/slack-cover.png']),
  ],
]);

export const isBundledGalleryImage = (
  applicationUniversalIdentifier: string,
  resourcePath: string,
): boolean => {
  const path = resourcePath.replaceAll('\\', '/').replace(/^\/+/, '');

  return (
    galleryPaths
      .get(applicationUniversalIdentifier)
      ?.has(path.startsWith('gallery/') ? `public/${path}` : path) ?? false
  );
};
