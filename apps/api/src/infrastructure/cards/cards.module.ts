import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CardController } from '@adapters/cards/http/card.controller';
import { CardRepository } from '@adapters/cards/persistence/card.repository';
import { CardService } from '@application/cards/card.service';
import { Card } from '@domain/card/card.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Card])],
  controllers: [CardController],
  providers: [CardService, CardRepository],
  exports: [CardService],
})
export class CardsModule {}
