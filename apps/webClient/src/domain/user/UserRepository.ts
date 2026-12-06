import { User } from "./user.entity";
import { UserSettings } from "./userSettings";

export type AccountExportFormat = "csv" | "pdf" | "excel";

export interface AccountExportParams {
  from: string;
  to: string;
  format: AccountExportFormat;
  locale?: string;
}

export interface AccountExportFile {
  blob: Blob;
  filename: string;
}

export interface UserRepository {
  getById: (id: number) => Promise<User> | null;
  getByEmail: (email: string) => Promise<User> | null;
  createUser: (user: Omit<User, "id">) => Promise<User>;
  getCurrentUser: () => Promise<User>;
  updateUser: (id: number, user: Partial<User>) => Promise<User> | null;
  /** Stores a profile photo (`data:image/...;base64,…`) and returns the
   *  account with its new `imageUrl`. */
  uploadAvatar: (dataUrl: string) => Promise<User | null>;
  deleteUser: (id: number) => Promise<void>;
  getUserSettings: () => Promise<UserSettings>;
  updateUserSettings: (settings: UserSettings) => Promise<UserSettings> | null;
  /** Grants or withdraws Finny's permission; the server stamps the date. */
  setAiConsent: (granted: boolean) => Promise<UserSettings>;
  /** Personal data export (transactions, budgets, goals) for a period. */
  exportAccountData: (
    params: AccountExportParams,
  ) => Promise<AccountExportFile>;
}
