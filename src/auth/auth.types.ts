import { UserRole } from '@prisma/client';

export const ADMIN_ROLE = 'ADMIN' as const;
export type AdminRole = typeof ADMIN_ROLE;
export type AppRole = UserRole | AdminRole;

export interface JwtPayload {
  sub: string;
  role: AppRole;
}

export interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}
