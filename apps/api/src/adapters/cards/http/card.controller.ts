import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CardService } from '@application/cards/card.service';
import { CreateCardDto, UpdateCardDto } from '@application/cards/dto/card.dto';
import { Card } from '@domain/card/card.entity';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

@ApiTags('cards')
@Controller('cards')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CardController {
  constructor(private readonly svc: CardService) {}

  @Get()
  @ApiOperation({ summary: 'List the cards of the current account' })
  @ApiResponse({ status: 200, type: [Card] })
  getAll(@Req() req) {
    return this.svc.list(req.user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Add a card manually' })
  @ApiResponse({ status: 201, type: Card })
  @ApiResponse({
    status: 400,
    description:
      'CARD_LIMIT_REACHED — the account already has the maximum of 4 cards.',
  })
  create(@Req() req, @Body() dto: CreateCardDto) {
    return this.svc.create(req.user.userId, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Edit a card' })
  @ApiResponse({ status: 200, type: Card })
  update(@Param('id') id: string, @Body() dto: UpdateCardDto, @Req() req) {
    return this.svc.update(req.user.userId, +id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove a card' })
  @ApiResponse({ status: 200, description: 'Deleted' })
  remove(@Param('id') id: string, @Req() req) {
    return this.svc.remove(req.user.userId, +id);
  }
}
