import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, type Db } from '@/lib/db';
import { appSettings } from '@/lib/db/schema';
import {
  parseEmailTemplates,
  resolveBranding,
  type Branding,
  type EmailTemplates,
} from '@/lib/email-templates/model';
import { setAppSetting } from './backup';

export const EMAIL_TEMPLATES_KEY = 'email_templates';

/** The saved templates, parsed defensively. Missing or invalid parts use the defaults. Throws when the database fails. */
export async function readEmailTemplates(db: Db = getDb()): Promise<EmailTemplates> {
  const row = (await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, EMAIL_TEMPLATES_KEY)).limit(1))[0];
  return row === undefined ? {} : parseEmailTemplates(row.value);
}

/**
 * For sending. A failed read gives the defaults, because a send that is already under way
 * (passwords issued) must not stop on it.
 */
export async function loadEmailTemplates(db: Db = getDb()): Promise<EmailTemplates> {
  try {
    return await readEmailTemplates(db);
  } catch (error) {
    console.error('Could not read email templates', error);
    return {};
  }
}

/** Banner and footer for the emails with fixed wording. */
export async function loadBranding(db: Db = getDb()): Promise<Branding> {
  return resolveBranding(await loadEmailTemplates(db));
}

/** Stores only what differs from the defaults. */
export async function saveEmailTemplates(templates: EmailTemplates, db: Db = getDb()): Promise<void> {
  await setAppSetting(EMAIL_TEMPLATES_KEY, templates, db);
}
