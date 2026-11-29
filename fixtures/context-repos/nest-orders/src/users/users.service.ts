import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface User { id: string; email: string; displayName: string }

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async createUser(email: string, displayName: string): Promise<User> {
    return { id: email, email, displayName };
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return await this.prisma.user.findUnique({ where: { email } }) as User | null;
  }
}
