import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import {
  type BodyPhoto,
  bodyPhotoUploadUrlSchema,
  type CreateBodyPhotoRequest,
  createBodyPhotoSchema,
  type CreateTryOnInput,
  createTryOnSchema,
  type TryOn,
  updateBodyPhotoSchema,
  type UploadUrlRequest,
  type UploadUrlResponse,
} from '@wardrobe/shared';
import type { AuthUser } from '../auth/auth';
import { CurrentUser } from '../auth/decorators';
import { BodyPhotosService } from './body-photos.service';
import { TryOnService } from './try-on.service';

/**
 * Routes under several prefixes, so the controller has none and each route
 * spells out its full path.
 */
@Controller()
export class TryOnController {
  constructor(
    private readonly bodyPhotos: BodyPhotosService,
    private readonly tryOns: TryOnService,
  ) {}

  // Same three-step upload as items: upload-url -> PUT -> POST { key }.
  @Post('body-photos/upload-url')
  @HttpCode(HttpStatus.OK)
  uploadUrl(
    @CurrentUser() user: AuthUser,
    @Body({ schema: bodyPhotoUploadUrlSchema }) body: UploadUrlRequest,
  ): Promise<UploadUrlResponse> {
    return this.bodyPhotos.createUploadUrl(user.id, body.contentType);
  }

  @Post('body-photos')
  createPhoto(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createBodyPhotoSchema }) body: CreateBodyPhotoRequest,
  ): Promise<BodyPhoto> {
    return this.bodyPhotos.create(user.id, body);
  }

  @Get('body-photos')
  listPhotos(@CurrentUser() user: AuthUser): Promise<BodyPhoto[]> {
    return this.bodyPhotos.findAll(user.id);
  }

  // PATCH /api/body-photos/:id { isDefault: true }
  @Patch('body-photos/:id')
  makeDefault(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body({ schema: updateBodyPhotoSchema }) _body: unknown,
  ): Promise<BodyPhoto> {
    return this.bodyPhotos.makeDefault(user.id, id);
  }

  @Delete('body-photos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePhoto(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.bodyPhotos.remove(user.id, id);
  }

  // POST /api/outfits/:id/try-on { bodyPhotoId? } -> QUEUED (or the cached one)
  @Post('outfits/:id/try-on')
  @HttpCode(HttpStatus.ACCEPTED)
  createTryOn(
    @CurrentUser() user: AuthUser,
    @Param('id') outfitId: string,
    @Body({ schema: createTryOnSchema }) body: CreateTryOnInput,
  ): Promise<TryOn> {
    return this.tryOns.create(user.id, outfitId, body.bodyPhotoId);
  }

  @Get('try-ons/:id')
  findTryOn(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<TryOn> {
    return this.tryOns.findOne(user.id, id);
  }
}
