import { BadRequestException, Body, Controller, Get, Patch } from '@nestjs/common';
import { type Me, type UpdateMeInput, updateMeSchema } from '@wardrobe/shared';
import type { AuthUser } from '../auth/auth';
import { CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { WeatherService } from '../weather/weather.service';

@Controller('me')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly weather: WeatherService,
  ) {}

  // GET /api/me
  @Get()
  async me(@CurrentUser() user: AuthUser): Promise<Me> {
    // city isn't part of Better Auth's session user, so read the row itself.
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { id: row.id, name: row.name, email: row.email, city: row.city };
  }

  // PATCH /api/me { city }
  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body({ schema: updateMeSchema }) body: UpdateMeInput): Promise<Me> {
    let city: string | null = null;
    if (body.city) {
      // Store the name the weather service resolved ("Paris, France"), so a
      // typo is caught now instead of silently giving no weather later.
      const place = await this.weather.geocode(body.city);
      if (!place) throw new BadRequestException(`Couldn't find a place called "${body.city}"`);
      city = place.name;
    }
    const row = await this.prisma.user.update({ where: { id: user.id }, data: { city } });
    return { id: row.id, name: row.name, email: row.email, city: row.city };
  }
}
