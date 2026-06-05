import { HttpException, HttpStatus } from '@nestjs/common';

export interface PlanFeatureDisabledResponse {
  message: string;
  code: string;
  feature: string;
  currentPlan: string;
}

export interface PlanCustomerLimitReachedResponse {
  message: string;
  code: string;
  currentPlan: string;
  customerLimit: number;
  activeCustomers: number;
}

export function planFeatureDisabled(
  feature: string,
  currentPlan: string,
): never {
  throw new HttpException(
    {
      message: 'Your current plan does not allow this feature.',
      code: 'PLAN_FEATURE_DISABLED',
      feature,
      currentPlan,
    } satisfies PlanFeatureDisabledResponse,
    HttpStatus.FORBIDDEN,
  );
}

export function planCustomerLimitReached(
  currentPlan: string,
  customerLimit: number,
  activeCustomers: number,
): never {
  throw new HttpException(
    {
      message: 'Customer limit reached for your current plan.',
      code: 'PLAN_CUSTOMER_LIMIT_REACHED',
      currentPlan,
      customerLimit,
      activeCustomers,
    } satisfies PlanCustomerLimitReachedResponse,
    HttpStatus.FORBIDDEN,
  );
}
