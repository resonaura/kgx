/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MailApp, ComposeApp } from './app.js';
export { Composer, plainHtml } from './composer.js';
export { plainFile } from './host.js';
export type {
  Fetched,
  MailBodies,
  MailHost,
  MailServer,
  Outgoing,
  OutgoingFile,
  PickedFile,
  Progress,
} from './host.js';
export type { Incoming } from './library/change.js';
export { readMail } from './library/read.js';
export { openKeptMail, openMail, type MailStore } from './library/store.js';
export type {
  Account as MailAccount,
  Address,
  Attachment as MailAttachment,
  Body as MailBody,
  Flag as MailFlag,
  Mailbox,
  MailChange,
  MailLibrary,
  MailRepository,
  Message as MailMessage,
  Role as MailRole,
} from './library/types.js';
export { shrinkPicture } from './library/shrink.js';
export { shownName } from './library/people.js';
export { followMail, linkToAccount } from './links.js';
export { mailMenus } from './menus.js';
export { firstMail } from './samples/index.js';
export { MailSession } from './session.js';
