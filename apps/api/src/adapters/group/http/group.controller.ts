import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  MessageEvent,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Res,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable } from 'rxjs';
import { GroupService } from '@application/group/group.service';
import { CreateGroupDto } from '@application/group/dto/create-group.dto';
import { JoinGroupDto } from '@application/group/dto/join-group.dto';
import { UpdateSharingDto } from '@application/group/dto/update-sharing.dto';
import { UploadGroupImageDto } from '@application/group/dto/upload-group-image.dto';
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

  /**
   * The caller's family, or a literal `null`.
   *
   * Written to the response by hand on purpose: Nest's Express adapter turns a
   * `null` return value into a `200` with an empty body, which axios hands to
   * the client as `""` and then any property access explodes. A `null` in the
   * body is valid JSON and reads the same in every client.
   */
  @Get('me')
  async getMine(@Req() req, @Res() res: Response) {
    const family = await this.groups.getMine(req.user.userId);
    res.status(HttpStatus.OK).json(family ?? null);
  }

  @Post()
  create(@Req() req, @Body() dto: CreateGroupDto) {
    return this.groups.create(req.user.userId, dto.name);
  }

  /**
   * Long-lived stream of family changes for the caller.
   *
   * Authenticated like every other route; the browser reaches it through the
   * same `/api` proxy as the rest of the app, so the session cookie travels
   * with the connection. The native WebView has no cookie channel (see
   * `api.config.ts`), which is why the client keeps a timed refetch as well.
   */
  @Sse('events')
  events(@Req() req): Observable<MessageEvent> {
    // The stream re-reads membership while it stays open, so creating or
    // joining a family does not require a reload to start receiving changes.
    return this.groups.eventsStream(req.user.userId);
  }

  /**
   * The family photo. Owner only, enforced in the service; the image arrives
   * as a base64 data URL, the same shape the avatar picker sends.
   */
  @Post('image')
  uploadImage(@Req() req, @Body() dto: UploadGroupImageDto) {
    return this.groups.setImage(req.user.userId, dto.dataUrl);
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

  /**
   * Owner-only removal of another member. The member id lives in the path
   * because the owner is acting on somebody else, unlike every other route
   * here, which only ever changes the caller's own row.
   */
  @Delete('members/:userId')
  removeMember(@Req() req, @Param('userId', ParseIntPipe) memberId: number) {
    return this.groups.removeMember(req.user.userId, memberId);
  }

  @Delete('membership')
  leave(@Req() req) {
    return this.groups.leave(req.user.userId);
  }
}
