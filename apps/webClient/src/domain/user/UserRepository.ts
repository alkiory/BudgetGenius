import { User } from "./user.entity";
import { UserSettings } from "./userSettings";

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
}
