import { IsString, Length, Matches } from 'class-validator';

export class PushTokenDto {
  @IsString()
  @Length(20, 4096)
  @Matches(/^\S+$/)
  token!: string;
}
