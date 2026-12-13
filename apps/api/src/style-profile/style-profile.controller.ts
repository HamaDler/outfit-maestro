import { Body, Controller, Get, Put } from '@nestjs/common';
import { type SaveStyleProfileInput, saveStyleProfileSchema, type StyleProfile } from '@wardrobe/shared';
import type { AuthUser } from '../auth/auth';
import { CurrentUser } from '../auth/decorators';
import { StyleProfileService } from './style-profile.service';

@Controller('style-profile')
export class StyleProfileController {
  constructor(private readonly profiles: StyleProfileService) {}

  // GET /api/style-profile -> the profile, or an empty one if never saved
  @Get()
  get(@CurrentUser() user: AuthUser): Promise<StyleProfile> {
    return this.profiles.get(user.id);
  }

  // PUT /api/style-profile -> replaces the whole profile (PUT = full
  // replacement, PATCH = partial change)
  @Put()
  save(
    @CurrentUser() user: AuthUser,
    @Body({ schema: saveStyleProfileSchema }) body: SaveStyleProfileInput,
  ): Promise<StyleProfile> {
    return this.profiles.save(user.id, body);
  }
}
