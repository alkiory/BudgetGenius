import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

@Entity('password_reset_tokens')
export class PasswordResetToken {
  @PrimaryGeneratedColumn()
  id: string;

  @Column()
  email: string;

  @Column()
  token: string;

  /**
   * Debe ser `timestamptz`, no `timestamp`.
   *
   * `AuthService.resetPassword` calcula la edad del token con `Date.now()`. Un
   * `timestamp` sin zona lo devuelve el driver como hora local del proceso, así
   * que en cualquier máquina fuera de UTC la edad sale desplazada por el offset:
   * con Europe/Madrid el enlace nace con una hora de más y se rechaza al
   * instante, y al oeste de UTC viviría una hora de más. Con zona, el instante
   * es el mismo en todas partes.
   */
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
