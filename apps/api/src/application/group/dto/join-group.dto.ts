import { IsString, Length } from 'class-validator';

export class JoinGroupDto {
  /** Ten characters, but the service normalises case and trims spaces first. */
  @IsString()
  @Length(6, 12)
  code: string;
}
