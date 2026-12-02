import { Body, Controller, Delete, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { GroupService } from '@application/group/group.service';
import { CreateGroupDto } from '@application/group/dto/create-group.dto';
import { JoinGroupDto } from '@application/group/dto/join-group.dto';
import { UpdateSharingDto } from '@application/group/dto/update-sharing.dto';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

/**
 * The caller's family. There is no group id in any path: an account belongs to
 * one family at a time (see `GroupMember`), so the id would only be a way to
 * ask for somebody else's.
 */
@Controller('groups')
@UseGuards(JwtAuthGuard)
export class GroupController {
  constructor(private readonly groups: GroupService) {}

  @Get('me')
  getMine(@Req() req) {
    return this.groups.getMine(req.user.userId);
  }

  @Post()
  create(@Req() req, @Body() dto: CreateGroupDto) {
    return this.groups.create(req.user.userId, dto.name);
  }

  @Post('invites')
  createInvite(@Req() req) {
    return this.groups.createInvite(req.user.userId);
  }

  @Post('join')
  join(@Req() req, @Body() dto: JoinGroupDto) {
    return this.groups.accept(req.user.userId, dto.code, {
      transactions: dto.sharesTransactions,
      budgets: dto.sharesBudgets,
    });
  }

  /**
   * What the caller shows the family. It only ever changes the caller's own
   * row, which is why there is no member id here.
   */
  @Patch('membership/sharing')
  updateSharing(@Req() req, @Body() dto: UpdateSharingDto) {
    return this.groups.updateSharing(req.user.userId, {
      transactions: dto.transactions,
      budgets: dto.budgets,
    });
  }

  @Delete('membership')
  leave(@Req() req) {
    return this.groups.leave(req.user.userId);
  }
}
