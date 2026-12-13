import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  type ClothingItem,
  type CreateClothingItemInput,
  createClothingItemSchema,
} from '@wardrobe/shared';
import { ItemsService } from './items.service';

@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  // GET /api/items
  @Get()
  findAll(): Promise<ClothingItem[]> {
    return this.items.findAll();
  }

  // POST /api/items -> 201 Created (Nest's default status for @Post)
  @Post()
  create(
    // `schema` attaches the shared zod schema to this parameter. The global
    // StandardSchemaValidationPipe (main.ts) validates the body against it before
    // this method runs, and responds 400 with the messages if it doesn't match.
    @Body({ schema: createClothingItemSchema }) body: CreateClothingItemInput,
  ): Promise<ClothingItem> {
    return this.items.create(body);
  }
}
