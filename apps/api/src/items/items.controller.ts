import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type CreateItemInput,
  createItemSchema,
  type Item,
  type ListItemsQuery,
  listItemsQuerySchema,
  type UpdateItemInput,
  updateItemSchema,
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

  // GET /api/items?category=TOP&color=navy&season=WINTER (all optional)
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query({ schema: listItemsQuerySchema }) query: ListItemsQuery,
  ): Promise<Item[]> {
    return this.items.findAll(user.id, query);
  }

  // GET /api/items/:id
  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Item> {
    return this.items.findOne(user.id, id);
  }

  // PATCH /api/items/:id -> the user corrects tags; sets userEdited
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body({ schema: updateItemSchema }) body: UpdateItemInput,
  ): Promise<Item> {
    return this.items.update(user.id, id, body);
  }

  // DELETE /api/items/:id -> 204 No Content (nothing left to return)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.items.remove(user.id, id);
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
