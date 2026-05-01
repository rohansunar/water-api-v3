import { Matches } from 'class-validator';

export class VerifyOtpDto {
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'phone must be E.164 format' })
  phone!: string;

  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit number' })
  code!: string;
}
