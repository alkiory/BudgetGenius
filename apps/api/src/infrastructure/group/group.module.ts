import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroupController } from '@adapters/group/http/group.controller';
import { CurrencyStatusController } from '@adapters/group/http/currency-status.controller';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { GroupService } from '@application/group/group.service';
import { GroupEventsService } from '@application/group/group-events.service';
import { Group } from '@domain/group/group.entity';
import { GroupInvite } from '@domain/group/group-invite.entity';
import { GroupMember } from '@domain/group/group-member.entity';
import { MediaModule } from '@infrastructure/media/media.module';
import { CurrencyModule } from '@infrastructure/currency/currency.module';
import { UserSettingsModule } from '@infrastructure/user/user-settings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Group, GroupMember, GroupInvite]),
    MediaModule,
    CurrencyModule,
    UserSettingsModule,
  ],
  controllers: [GroupController, CurrencyStatusController],
  providers: [GroupService, FamilyScopeService, GroupEventsService],
  exports: [GroupService, FamilyScopeService, GroupEventsService],
})
export class GroupModule {}
