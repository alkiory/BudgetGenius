import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@infrastructure/auth/guards/roles.guard';
import { Roles } from '@infrastructure/auth/decorators/roles.decorator';
import { UserRole } from '@domain/user/user.entity';
import { EmailHealthService } from '@application/superadmin/email-health.service';

/**
 * Deliverability view for the operator (11.8).
 *
 * Same gate as the rest of the backoffice: `JwtAuthGuard` + `RolesGuard` with
 * `@Roles(superadmin)`. It is the only superadmin route that returns account
 * rows, so it stays read-only and limited to the fields the Resend webhook
 * filled in.
 */
@ApiTags('superadmin')
@ApiBearerAuth()
@Controller('superadmin/email-health')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPERADMIN)
export class EmailHealthController {
  constructor(private readonly emailHealth: EmailHealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Accounts with a current bounce or a spam complaint',
    description:
      'Counters plus the most recent accounts, newest problem first. Fed by the Resend webhook (email.bounced / email.complained).',
  })
  getReport() {
    return this.emailHealth.getReport();
  }
}
