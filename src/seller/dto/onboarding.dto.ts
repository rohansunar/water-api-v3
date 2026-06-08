import { IsIn, IsString } from 'class-validator';

export const ONBOARDING_STEPS = [
  'WELCOME',
  'PROFILE',
  'AREA',
  'SUBSCRIPTION',
  'WALLET',
  'CUSTOMERS',
  'COMPLETE',
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export class CompleteOnboardingStepDto {
  @IsString()
  @IsIn(ONBOARDING_STEPS)
  step: OnboardingStep;
}
