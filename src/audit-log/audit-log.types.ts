import { AuditAction, AuditActorRole, AuditEntityType } from '@prisma/client';
import { ADMIN_ROLE, JwtPayload } from '../auth/auth.types';

export interface AuditActor {
  role: AuditActorRole;
  id: string;
}

export interface AuditEvent {
  sellerId: string;
  entityType: AuditEntityType;
  entityId: string;
  action: AuditAction;
  actor: AuditActor;
  snapshot?: unknown;
  changes?: unknown;
}

export function toAuditActor(user: JwtPayload): AuditActor {
  return {
    role:
      user.role === ADMIN_ROLE ? AuditActorRole.ADMIN : AuditActorRole.SELLER,
    id: user.sub,
  };
}
