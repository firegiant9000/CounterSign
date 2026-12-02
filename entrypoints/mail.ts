import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { readGmail } from '../shell/mail/page/read';

export default defineUnlistedScript(() =>
  readGmail(document, String(window.getSelection() ?? '')),
);
