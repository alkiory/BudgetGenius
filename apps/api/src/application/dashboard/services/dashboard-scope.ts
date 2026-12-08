/**
 * Which ledger a dashboard read may sum.
 *
 * `personal` (the default) is only the caller's own rows: a relative's
 * movements never land in someone else's panel. `group` is the dedicated
 * family panel and reads only the rows a member published, across the whole
 * family. Keeping the two apart is the point — mixing them made the figures
 * impossible to read.
 */
export type DashboardScope = 'personal' | 'group';

export const isGroupScope = (scope?: string): boolean => scope === 'group';
