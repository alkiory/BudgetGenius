import type { Family, FamilyInvite, MemberSharing } from "./family.entity";

export interface FamilyRepository {
  /** The caller's family, or null when they have not joined one. */
  getMine: () => Promise<Family | null>;
  create: (name: string) => Promise<Family>;
  createInvite: () => Promise<FamilyInvite>;
  join: (code: string, sharing?: Partial<MemberSharing>) => Promise<Family>;
  /** Only ever changes the caller's own row. */
  updateSharing: (sharing: Partial<MemberSharing>) => Promise<MemberSharing>;
  leave: () => Promise<void>;
}
