import { createHash } from 'crypto';
import { Repository } from 'typeorm';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PasswordResetToken } from '@domain/auth/password-reset.entity';

/**
 * Hash con el que se guarda y se busca un token de reset.
 *
 * El valor en claro solo existe en el enlace que viaja por correo: si alguien
 * lee `password_reset_tokens`, ve hashes y no puede abrir ninguna cuenta. No se
 * usa bcrypt a propósito — el token ya son 32 bytes aleatorios, no una
 * contraseña adivinable, y esto se ejecuta en cada solicitud de reset.
 */
export const hashResetToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class PasswordResetRepository {
  constructor(
    @InjectRepository(PasswordResetToken)
    private readonly repo: Repository<PasswordResetToken>,
  ) {}

  async saveToken(email: string, token: string): Promise<PasswordResetToken> {
    const resetToken = this.repo.create({
      email,
      token: hashResetToken(token),
    });
    return this.repo.save(resetToken);
  }

  async findToken(token: string): Promise<PasswordResetToken | null> {
    return this.repo.findOne({ where: { token: hashResetToken(token) } });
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
