import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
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
 * `@Roles(superadmin)`. It is the only superadmin surface that touches account
 * rows, and it only reads or clears the deliverability flags the Resend
 * webhook wrote: no other account field changes through here.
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

  @Post(':id/clear-bounce')
  @HttpCode(200)
  @ApiOperation({ summary: 'Clear the stored bounce of one account' })
  clearBounce(@Param('id', ParseIntPipe) id: number) {
    return this.emailHealth.clearBounce(id);
  }

  @Post(':id/opt-out-marketing')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn campaign email off for one account' })
  optOutMarketing(@Param('id', ParseIntPipe) id: number) {
    return this.emailHealth.optOutMarketing(id);
  }
}
