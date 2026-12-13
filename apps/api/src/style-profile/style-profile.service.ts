import { Injectable, Logger } from '@nestjs/common';
import type { SaveStyleProfileInput, StyleProfile } from '@wardrobe/shared';
import { AiService } from '../ai/ai.service';
import type { StyleProfileModel } from '../generated/prisma/models';
import { PrismaService } from '../prisma/prisma.service';

const EMPTY: StyleProfile = {
  rawText: '',
  summary: null,
  avoidColors: [],
  favColors: [],
  fit: null,
  minFormality: null,
  maxFormality: null,
  neverItemIds: [],
  updatedAt: null,
};

@Injectable()
export class StyleProfileService {
  private readonly logger = new Logger(StyleProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  async get(userId: string): Promise<StyleProfile> {
    const row = await this.prisma.styleProfile.findUnique({ where: { userId } });
    return row ? toDto(row) : EMPTY;
  }

  /**
   * Saves the profile. The free text is condensed by the cheap model only when
   * it changed: that one call happens once per edit, instead of sending the
   * full text with every outfit request.
   */
  async save(userId: string, input: SaveStyleProfileInput): Promise<StyleProfile> {
    const previous = await this.prisma.styleProfile.findUnique({ where: { userId } });

    let summary = previous?.summary ?? null;
    if (!input.rawText) {
      summary = null;
    } else if (input.rawText !== previous?.rawText || !summary) {
      summary = await this.condense(input.rawText);
    }

    // Keep only ids of this user's own items: the list becomes a database
    // filter later, and must not be usable to probe other users' ids.
    const owned = await this.prisma.item.findMany({
      where: { userId, id: { in: input.neverItemIds } },
      select: { id: true },
    });
    const data = { ...input, neverItemIds: owned.map((i) => i.id), summary };

    // upsert = update the row if it exists, otherwise create it.
    const row = await this.prisma.styleProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return toDto(row);
  }

  /** Null when AI isn't configured or the call fails; the raw text is used instead. */
  private async condense(rawText: string): Promise<string | null> {
    if (!this.ai.isConfigured('profile')) return null;
    try {
      return (await this.ai.condenseStyleProfile(rawText)).summary;
    } catch (error) {
      this.logger.warn(`Couldn't condense style profile: ${String(error)}`);
      return null;
    }
  }
}

function toDto(row: StyleProfileModel): StyleProfile {
  return {
    rawText: row.rawText,
    summary: row.summary,
    avoidColors: row.avoidColors,
    favColors: row.favColors,
    fit: row.fit as StyleProfile['fit'],
    minFormality: row.minFormality,
    maxFormality: row.maxFormality,
    neverItemIds: row.neverItemIds,
    updatedAt: row.updatedAt.toISOString(),
  };
}
