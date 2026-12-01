import { UserDto } from '@application/user/dto/user.dto';
import { User } from './user.entity';

export interface UserRepositoryPort {
  createUser({
    name,
    surname,
    email,
    password,
    role,
    authProvider,
  }: Omit<UserDto, 'id' | 'isPremium'>): Promise<User>;

  findByEmail(email: string): Promise<User | null>;

  findById(id: number): Promise<User | null>;

  /**
   * Whether the row exists, without loading it. Unlike `findById`, a database
   * error is raised: a caller that acts on "this account is gone" must not
   * confuse it with "the database could not answer".
   */
  existsById(id: number): Promise<boolean>;

  updateUser(id: number, updateUserDto: UserDto): Promise<User>;

  deleteUser(id: number): Promise<void>;

  save(user: UserDto): Promise<User>;
}
