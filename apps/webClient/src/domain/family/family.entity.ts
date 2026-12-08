/** What a member of a family can be. */
export type FamilyRole = "owner" | "member";

/** Which of a member's numbers the rest of the family is allowed to see. */
export interface MemberSharing {
  transactions: boolean;
  budgets: boolean;
}

export interface FamilyMember {
  userId: number;
  name: string;
  /** Profile photo, already a server path; null renders the initials. */
  imageUrl: string | null;
  role: FamilyRole;
  joinedAt: string;
  sharing: MemberSharing;
}

export interface Family {
  id: number;
  name: string;
  /** The family photo, only the owner can change it. */
  imageUrl: string | null;
  ownerId: number | null;
  /** The owner's currency; a member whose own currency differs sees a notice
   *  before the converted family totals. */
  ownerCurrency: "USD" | "EUR" | "COP";
  /** The caller's role, so the panel knows whether they manage the family. */
  role: FamilyRole;
  seatsLeft: number;
  members: FamilyMember[];
}

/** One-use code that lets another person into the family. */
export interface FamilyInvite {
  code: string;
  expiresAt: string;
}
