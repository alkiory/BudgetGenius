import { Repository } from 'typeorm';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PasswordResetToken } from '@domain/auth/password-reset.entity';

@Injectable()
export class PasswordResetRepository {
  constructor(
    @InjectRepository(PasswordResetToken)
    private readonly repo: Repository<PasswordResetToken>,
  ) {}

  async saveToken(email: string, token: string): Promise<PasswordResetToken> {
    const resetToken = this.repo.create({ email, token });
    return this.repo.save(resetToken);
  }

  async findToken(token: string): Promise<PasswordResetToken | null> {
    return this.repo.findOne({ where: { token } });
  }

  /**
   * Borra el token y dice si esta llamada lo borró de verdad.
   *
   * Ese booleano es la puerta de un solo uso: de dos peticiones concurrentes
   * con el mismo enlace, solo la que recibe `affected === 1` puede seguir y
   * cambiar la contraseña. Un `DELETE` que no afecta filas significa que otra
   * petición ya lo gastó.
   */
  async deleteToken(id: string): Promise<boolean> {
    const result = await this.repo.delete(id);
    return (result.affected ?? 0) > 0;
  }
}
