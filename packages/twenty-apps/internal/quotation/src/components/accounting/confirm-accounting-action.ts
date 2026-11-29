import { enqueueSnackbar, openCommandConfirmationModal } from 'twenty-sdk/front-component';

// The front component runs in a worker. Only the supported host confirmation
// bridge may request confirmation. A missing bridge is a refusal, never consent.
let pending = false;
const notifyRefusal = async (message: string) => {
  try { await enqueueSnackbar({ message, variant: 'error' }); }
  catch { /* fail closed even if host feedback is unavailable */ }
};

export const confirmAccountingAction = async (subtitle: string, title = 'تأیید عملیات'): Promise<boolean> => {
  if (pending) {
    await notifyRefusal('یک پنجره تأیید دیگر در انتظار پاسخ است؛ عملیات انجام نشد.');
    return false;
  }
  pending = true;
  try {
    const result = await openCommandConfirmationModal({ title, subtitle, confirmButtonText: 'تأیید', confirmButtonAccent: 'blue' });
    if (result === 'confirm') return true;
    if (result !== 'cancel') await notifyRefusal('نتیجه تأیید معتبر نیست؛ عملیات انجام نشد.');
    return false;
  } catch {
    await notifyRefusal('پنجره تأیید در دسترس نیست؛ عملیات انجام نشد.');
    return false;
  } finally { pending = false; }
};
