import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@infrastructure/auth/guards/roles.guard';
import { Roles } from '@infrastructure/auth/decorators/roles.decorator';
import { UserRole } from '@domain/user/user.entity';
import { EmailCampaign } from '@domain/superadmin/email-campaign.entity';
import { EmailCampaignService } from '@application/superadmin/email-campaign.service';
import {
  CreateEmailCampaignDto,
  UpdateEmailCampaignDto,
} from '@application/superadmin/dto/email-campaign.dto';

@ApiTags('superadmin')
@ApiBearerAuth()
@Controller('superadmin/email-campaigns')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPERADMIN)
export class EmailCampaignController {
  constructor(private readonly campaigns: EmailCampaignService) {}

  @Get()
  @ApiOperation({ summary: 'List email campaigns, newest first' })
  @ApiResponse({ status: 200, type: [EmailCampaign] })
  list() {
    return this.campaigns.findAll();
  }

  @Post()
  @ApiOperation({ summary: 'Create a draft or schedule a campaign' })
  create(@Body() dto: CreateEmailCampaignDto) {
    return this.campaigns.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Edit a draft or reschedule a campaign' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEmailCampaignDto,
  ) {
    return this.campaigns.update(id, dto);
  }

  @Post(':id/send')
  @ApiOperation({ summary: 'Send a campaign now, ignoring its schedule' })
  @ApiResponse({
    status: 409,
    description: 'The campaign is already being sent or was already sent',
  })
  send(@Param('id', ParseIntPipe) id: number) {
    return this.campaigns.sendNow(id);
  }

  @Post(':id/release')
  @ApiOperation({
    summary: 'Recover a campaign stuck in sending after its process died',
  })
  @ApiResponse({
    status: 409,
    description: 'The campaign is not sending, or may still be running',
  })
  release(@Param('id', ParseIntPipe) id: number) {
    return this.campaigns.releaseStuck(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a campaign that was not sent yet' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.campaigns.remove(id);
  }
}
