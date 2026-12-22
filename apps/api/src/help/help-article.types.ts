/**
 * One "how do I ...?" answer for the in-app help chat. Content mirrors
 * docs/USER_GUIDE.md -- when a flow changes, update both.
 */
export interface HelpArticle {
  /** Stable id, referenced by `related` and by the web client. */
  id: string;
  /** Short Thai title, also shown as a suggestion chip. */
  title: string;
  /** Words/phrases staff are likely to type (Thai, English, slang). */
  keywords: string[];
  /** Menu breadcrumb as shown in the sidebar. */
  menu?: string;
  /** Web route the "open this page" button navigates to. */
  path?: string;
  /** User needs ANY of these to do the task (empty = everyone). */
  permissions?: string[];
  steps: string[];
  notes?: string[];
  related?: string[];
}
