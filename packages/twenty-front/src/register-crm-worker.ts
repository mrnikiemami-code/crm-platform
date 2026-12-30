// Keep development and browser mocks free to use their own worker.
if (
  import.meta.env.PROD &&
  window.isSecureContext &&
  'serviceWorker' in navigator
) {
  void navigator.serviceWorker
    .register('/crm-sw.js', { updateViaCache: 'none' })
    .catch(() => {
      console.warn('CRM offline support is unavailable.');
    });
}
