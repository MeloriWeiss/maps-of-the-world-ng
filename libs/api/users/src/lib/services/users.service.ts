import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaMainService } from '@wm/api/database-main';
import { UserResponseDto } from '@wm/shared/users';
import { ConsentDocumentsService } from '@wm/api/auth';
import { LEGAL_DOCUMENT_KEYS } from '@wm/shared/legal';

/** Выполняет операции с данными пользователей. */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaMainService,
    private readonly consents: ConsentDocumentsService,
  ) {}

  async getMe(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) throw new NotFoundException('User not found');

    const pendingDocuments = await this.consents.pendingAll(userId);
    const result: UserResponseDto = {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      status: user.status,
      pendingDocuments,
      pendingConsent:
        pendingDocuments.find(
          (document) =>
            document.documentKey === LEGAL_DOCUMENT_KEYS.personalDataProcessing,
        ) ?? null,
    };

    return result;
  }

  getUsers() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        username: true,
        role: true,
        status: true,
      },
    });
  }
}
