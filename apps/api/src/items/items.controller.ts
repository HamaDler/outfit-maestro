import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type CreateItemInput,
  createItemSchema,
  type Item,
  type UploadUrlRequest,
  uploadUrlRequestSchema,
  type UploadUrlResponse,
} from '@wardrobe/shared';
import type { AuthUser } from '../auth/auth';
import { CurrentUser } from '../auth/decorators';
import { ItemsService } from './items.service';

/**
 * No @Public() here, so the global AuthGuard requires a session for every
 * route, and @CurrentUser() is always set. Every query below is scoped to
 * that user's id: never trust an id from the request body to say whose data it is.
 *
 * Adding an item takes three requests:
 *   1. POST /api/items/upload-url  -> { key, uploadUrl }
 *   2. PUT  <uploadUrl>            (photo bytes go straight to storage)
 *   3. POST /api/items { key }     -> the new item
 */
@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  // GET /api/items
  @Get()
  findAll(@CurrentUser() user: AuthUser): Promise<Item[]> {
    return this.items.findAll(user.id);
  }

  // POST /api/items/upload-url. POST because each call mints a new URL, but
  // nothing is stored yet, so 200 OK rather than @Post's default 201 Created.
  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  createUploadUrl(
    @CurrentUser() user: AuthUser,
    @Body({ schema: uploadUrlRequestSchema }) body: UploadUrlRequest,
  ): Promise<UploadUrlResponse> {
    return this.items.createUploadUrl(user.id, body.contentType);
  }

  // POST /api/items -> 201 Created
  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: createItemSchema }) body: CreateItemInput): Promise<Item> {
    return this.items.create(user.id, body.key);
  }

  // POST /api/items/:id/retag -> runs background removal + tagging again
  // (retry after FAILED, or tag items added before an AI key was set).
  @Post(':id/retag')
  @HttpCode(HttpStatus.OK)
  retag(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Item> {
    return this.items.retag(user.id, id);
  }
}
