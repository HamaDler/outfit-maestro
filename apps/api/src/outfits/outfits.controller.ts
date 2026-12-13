import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type CreateOutfitInput,
  createOutfitSchema,
  type GenerateOutfitsRequest,
  type GenerateOutfitsResponse,
  generateOutfitsSchema,
  type ListOutfitsQuery,
  listOutfitsQuerySchema,
  type Outfit,
  type SwapItemInput,
  swapItemSchema,
  type UpdateOutfitInput,
  updateOutfitSchema,
} from '@wardrobe/shared';
import type { AuthUser } from '../auth/auth';
import { CurrentUser } from '../auth/decorators';
import { OutfitsService } from './outfits.service';

@Controller('outfits')
export class OutfitsController {
  constructor(private readonly outfits: OutfitsService) {}

  // POST /api/outfits/generate -> 1-3 suggestions (unsaved until PATCH saved=true).
  // 200, not 201: it's a computation; the outfits are a side record.
  @Post('generate')
  @HttpCode(HttpStatus.OK)
  generate(
    @CurrentUser() user: AuthUser,
    @Body({ schema: generateOutfitsSchema }) body: GenerateOutfitsRequest,
  ): Promise<GenerateOutfitsResponse> {
    return this.outfits.generate(user.id, body);
  }

  // POST /api/outfits { itemIds } -> a hand-picked outfit, saved, no AI
  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: createOutfitSchema }) body: CreateOutfitInput): Promise<Outfit> {
    return this.outfits.createFromItems(user.id, body);
  }

  // GET /api/outfits?saved=true
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query({ schema: listOutfitsQuerySchema }) query: ListOutfitsQuery,
  ): Promise<Outfit[]> {
    return this.outfits.findAll(user.id, query);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Outfit> {
    return this.outfits.findOne(user.id, id);
  }

  // PATCH /api/outfits/:id { saved?, worn? }
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body({ schema: updateOutfitSchema }) body: UpdateOutfitInput,
  ): Promise<Outfit> {
    return this.outfits.update(user.id, id, body);
  }

  // POST /api/outfits/:id/swap { itemId, replacementId }
  @Post(':id/swap')
  @HttpCode(HttpStatus.OK)
  swap(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body({ schema: swapItemSchema }) body: SwapItemInput,
  ): Promise<Outfit> {
    return this.outfits.swap(user.id, id, body);
  }
}
