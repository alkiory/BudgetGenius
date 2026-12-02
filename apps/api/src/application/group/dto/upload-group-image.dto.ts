import { IsString, MaxLength } from 'class-validator';

/** `data:image/png;base64,…`, produced by the family photo picker. */
export class UploadGroupImageDto {
  @IsString()
  @MaxLength(8_000_000)
  dataUrl: string;
}
