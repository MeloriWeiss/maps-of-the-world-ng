import { UserRole, UserStatus } from '../models/user-access';
import type { ConsentVersionSummary, LegalDocumentSummary } from '../../legal';

/** Поля пользователя, включаемые в ответы API. */
export interface UserResponseDto {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  status: UserStatus;
  pendingConsent?: ConsentVersionSummary | null;
  pendingDocuments?: LegalDocumentSummary[];
}
