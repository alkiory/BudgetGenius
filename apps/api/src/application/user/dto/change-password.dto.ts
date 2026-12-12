import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Re-authentication plus the new credential.
 *
 * The current password is required for an account that already has one, so a
 * hijacked session cannot lock the owner out of their own account. A Google
 * account has no password to prove (the session proves it), so the field is
 * optional and the service skips the check only in that case. The new password
 * is bounded like the signup password. The profile endpoint deliberately does
 * not accept `password`: a credential is not a profile field.
 */
export class ChangePasswordDto {
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  newPassword: string;
}
