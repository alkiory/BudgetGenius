import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { PrimaryGeneratedColumn } from 'typeorm';

export class UserDto {
  @PrimaryGeneratedColumn()
  id: number;

  @IsString()
  @IsOptional()
  name: string;

  @IsString()
  @IsOptional()
  surname: string;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsOptional()
  password: string;

  @IsString()
  authProvider: 'email' | 'google';

  @IsString()
  role: string;

  @IsString()
  @IsOptional()
  refreshToken: string;

  /** `/api/media/<file>` of the profile photo. Written by the avatar upload,
   *  never accepted from a profile update body. */
  @IsString()
  @IsOptional()
  imageUrl?: string | null;

  // @deprecated — kept for API response backward compatibility; always true for MVP.
  @IsBoolean()
  isPremium: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}
