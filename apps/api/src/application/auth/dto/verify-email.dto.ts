import { IsNotEmpty, IsString } from 'class-validator';

export class VerifyEmailDto {
  /** Signed 24 h token taken from the welcome email link. */
  @IsString()
  @IsNotEmpty()
  token: string;
}
