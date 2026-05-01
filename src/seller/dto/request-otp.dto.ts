import { Matches } from 'class-validator';

export class RequestOtpDto {
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'phone must be E.164 format' })
  phone!: string;
}
