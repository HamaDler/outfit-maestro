import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  type Category,
  type CreateOutfitInput,
  type FillMode,
  type GenerateOutfitsRequest,
  type GenerateOutfitsResponse,
  isCompleteOutfit,
  type ListOutfitsQuery,
  type Outfit,
  SLOT_FOR_CATEGORY,
  type Slot,
  type SwapItemInput,
  type UpdateOutfitInput,
  type WeatherSummary,
} from '@wardrobe/shared';
import { NoObjectGeneratedError } from 'ai';
import { AiService } from '../ai/ai.service';
import { Prisma } from '../generated/prisma/client';
import type { ItemModel } from '../generated/prisma/models';
import { ItemsService } from '../items/items.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toTryOn } from '../try-on/try-on.view';
import { type Place, WeatherService } from '../weather/weather.service';
import {
  blockedCategories,
  type CandidateInfo,
  checkOutfits,
  missingNeeded,
  seasonFor,
  type ValidOutfit,
  WARMTH_CATEGORIES,
  warmthRange,
} from './outfit-rules';

/** Items worn this recently are left out of suggestions (spec: "avoid recently worn"). */
const RECENTLY_WORN_DAYS = 3;
/** Per category, to keep the prompt small (and cheap) with a big wardrobe. */
const MAX_CANDIDATES_PER_CATEGORY = 25;
/** The profile's raw text is used when it was never condensed; capped to keep prompts small. */
const RAW_PROFILE_MAX_CHARS = 600;

/** Everything an Outfit response needs, loaded in one query. */
const OUTFIT_INCLUDE = {
  items: { include: { item: true } },
  missing: true,
  tryOns: { orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.OutfitInclude;
type OutfitRow = Prisma.OutfitGetPayload<{ include: typeof OUTFIT_INCLUDE }>;

@Injectable()
export class OutfitsService {
  private readonly logger = new Logger(OutfitsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly items: ItemsService,
    private readonly storage: StorageService,
    private readonly weather: WeatherService,
  ) {}

  /**
   * POST /outfits/generate. The order matters for cost: everything that can
   * be decided by a database query (weather, filters, hard rules) happens
   * before the model sees anything, so the prompt only holds items that are
   * actually allowed.
   */
  async generate(userId: string, input: GenerateOutfitsRequest): Promise<GenerateOutfitsResponse> {
    const date = input.targetDate ?? new Date().toISOString().slice(0, 10);
    const anchors = input.mode === 'ANCHORED' ? await this.loadAnchors(userId, input.anchorIds) : [];
    const anchorSlots = new Set(anchors.map((a) => SLOT_FOR_CATEGORY[a.category!]));

    // Hand-picked and nothing to add: save it as is, no model call.
    if (input.mode === 'ANCHORED' && (input.fill === 'NONE' || isCompleteOutfit(anchorSlots))) {
      const outfit = await this.savePlain(userId, anchors, { date, fill: input.fill, note: input.note });
      return { requestId: outfit.requestId, outfits: [await this.toOutfit(outfit)], weather: null, usedModel: false };
    }

    // In ANCHORED mode the fill choice decides; otherwise the slider does.
    const maxMissing = input.mode === 'ANCHORED' ? (input.fill === 'ALLOW_MISSING' ? Math.max(1, input.maxMissing) : 0) : input.maxMissing;
    const fill: FillMode = input.mode === 'ANCHORED' ? input.fill : maxMissing > 0 ? 'ALLOW_MISSING' : 'WARDROBE';

    const place = await this.placeFor(userId, input.location);
    const weather = place ? await this.weather.forDate(place, date) : null;
    const profile = await this.prisma.styleProfile.findUnique({ where: { userId } });

    const candidates = await this.findCandidates(userId, {
      date,
      latitude: place?.latitude ?? null,
      weather,
      profile,
      anchors,
      anchorSlots,
      includeRecentlyWorn: input.includeRecentlyWorn,
    });

    // Fail fast, before paying for a model call that can't succeed.
    const available = new Set([...anchorSlots, ...candidates.map((c) => SLOT_FOR_CATEGORY[c.category!])]);
    const needed = missingNeeded(available);
    if (needed > maxMissing) {
      throw new UnprocessableEntityException(
        `Not enough matching items for a full outfit (${describeGaps(available)}). ` +
          'Add more items, allow missing pieces, or include recently worn items.',
      );
    }

    const known = new Map<string, CandidateInfo>(
      [...anchors, ...candidates].map((item) => [item.id, { id: item.id, slot: SLOT_FOR_CATEGORY[item.category!] }]),
    );
    const context = buildContext({
      profile,
      date,
      weather,
      mode: input.mode,
      prompt: input.prompt,
      note: input.note,
      count: input.count,
      maxMissing,
      anchors,
      candidates,
    });

    // One retry with the problems listed, if the first answer had no usable outfit.
    let totalCost: number | null = 0;
    let modelId = '';
    let valid: ValidOutfit[] = [];
    let prompt = context;
    for (let attempt = 1; attempt <= 2 && valid.length === 0; attempt++) {
      let call;
      try {
        call = await this.ai.pickOutfits(prompt, input.better);
      } catch (error) {
        // The answer didn't match the JSON schema: treat it like a bad answer.
        if (!NoObjectGeneratedError.isInstance(error)) throw error;
        this.logger.warn(`Outfit answer was not valid JSON (attempt ${attempt})`);
        prompt = `${context}\n\nYour previous answer did not match the required JSON format. Answer again.`;
        continue;
      }
      modelId = call.modelId;
      totalCost = totalCost === null || call.costUsd === null ? null : totalCost + call.costUsd;
      const checked = checkOutfits(call.result, known, anchors.map((a) => a.id), maxMissing);
      valid = checked.valid.slice(0, input.count);
      if (checked.problems.length > 0) this.logger.warn(`Outfit answer problems (attempt ${attempt}): ${checked.problems.join('; ')}`);
      prompt = `${context}\n\nYour previous answer was rejected:\n- ${checked.problems.join('\n- ')}\nFix these problems.`;
    }
    if (valid.length === 0) throw new BadGatewayException("The AI model didn't return a usable outfit. Please try again.");

    const request = await this.prisma.outfitRequest.create({
      data: {
        userId,
        mode: input.mode,
        prompt: input.prompt,
        note: input.note,
        anchorIds: anchors.map((a) => a.id),
        fill,
        targetDate: new Date(date),
        maxMissing,
        weather: weather ? (weather as unknown as Prisma.InputJsonObject) : Prisma.DbNull,
        usedModel: true,
        model: modelId,
        costUsd: totalCost,
        // Nested create: the request, its outfits, their items and missing
        // pieces are all inserted in one transaction.
        outfits: {
          create: valid.map((o) => ({
            userId,
            reason: o.reason,
            items: { create: o.items },
            missing: { create: o.missing.map((m) => ({ ...m, colors: m.colors.map((c) => c.toLowerCase()) })) },
          })),
        },
      },
      include: { outfits: { include: OUTFIT_INCLUDE, orderBy: { createdAt: 'asc' } } },
    });

    return {
      requestId: request.id,
      outfits: await Promise.all(request.outfits.map((o) => this.toOutfit(o))),
      weather,
      usedModel: true,
    };
  }

  /** POST /outfits: the user picked every item; saved straight away. */
  async createFromItems(userId: string, input: CreateOutfitInput): Promise<Outfit> {
    const anchors = await this.loadAnchors(userId, input.itemIds);
    const outfit = await this.savePlain(userId, anchors, {
      date: new Date().toISOString().slice(0, 10),
      fill: 'NONE',
      saved: true,
    });
    return this.toOutfit(outfit);
  }

  async findAll(userId: string, query: ListOutfitsQuery): Promise<Outfit[]> {
    const rows = await this.prisma.outfit.findMany({
      where: { userId, saved: query.saved },
      include: OUTFIT_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return Promise.all(rows.map((row) => this.toOutfit(row)));
  }

  async findOne(userId: string, id: string): Promise<Outfit> {
    return this.toOutfit(await this.findOwned(userId, id));
  }

  /** PATCH /outfits/:id: save/unsave, or mark as worn today. */
  async update(userId: string, id: string, input: UpdateOutfitInput): Promise<Outfit> {
    const outfit = await this.findOwned(userId, id);
    const now = new Date();
    // A transaction: either the outfit and all its items are marked, or none.
    await this.prisma.$transaction([
      this.prisma.outfit.update({
        where: { id },
        data: { saved: input.saved, wornOn: input.worn ? now : undefined },
      }),
      ...(input.worn
        ? [
            this.prisma.item.updateMany({
              where: { id: { in: outfit.items.map((i) => i.itemId) }, userId },
              data: { lastWornAt: now },
            }),
          ]
        : []),
    ]);
    return this.findOne(userId, id);
  }

  /** POST /outfits/:id/swap: replace one item with another of the same slot. */
  async swap(userId: string, id: string, input: SwapItemInput): Promise<Outfit> {
    const outfit = await this.findOwned(userId, id);
    const current = outfit.items.find((i) => i.itemId === input.itemId);
    if (!current) throw new NotFoundException('That item is not in this outfit');
    if (outfit.items.some((i) => i.itemId === input.replacementId)) {
      throw new BadRequestException('The replacement is already in this outfit');
    }

    const replacement = await this.prisma.item.findFirst({
      where: { id: input.replacementId, userId, status: 'READY' },
    });
    if (!replacement?.category) throw new NotFoundException('Replacement item not found');
    if (SLOT_FOR_CATEGORY[replacement.category] !== current.slot) {
      throw new BadRequestException(`The replacement must be a ${current.slot.toLowerCase()} item`);
    }

    // The join row's id includes itemId, so a swap is delete + create.
    await this.prisma.$transaction([
      this.prisma.outfitItem.delete({ where: { outfitId_itemId: { outfitId: id, itemId: input.itemId } } }),
      this.prisma.outfitItem.create({
        data: { outfitId: id, itemId: replacement.id, slot: current.slot, pinned: current.pinned },
      }),
      // An old try-on no longer shows this outfit.
      this.prisma.tryOn.deleteMany({ where: { outfitId: id } }),
    ]);
    return this.findOne(userId, id);
  }

  /** Used by TryOnService: the outfit row with its items, if this user owns it. */
  async findOwned(userId: string, id: string): Promise<OutfitRow> {
    const outfit = await this.prisma.outfit.findFirst({ where: { id, userId }, include: OUTFIT_INCLUDE });
    if (!outfit) throw new NotFoundException('Outfit not found');
    return outfit;
  }

  async toOutfit(row: OutfitRow): Promise<Outfit> {
    const order: Slot[] = ['OUTER', 'TOP', 'ONE_PIECE', 'BOTTOM', 'SHOES', 'ACCESSORY'];
    const items = [...row.items].sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
    return {
      id: row.id,
      reason: row.reason,
      saved: row.saved,
      wornOn: row.wornOn?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      items: await Promise.all(
        items.map(async (i) => ({ slot: i.slot, pinned: i.pinned, item: await this.items.toItem(i.item) })),
      ),
      missing: row.missing.map((m) => ({
        id: m.id,
        slot: m.slot,
        description: m.description,
        category: m.category,
        colors: m.colors,
      })),
      tryOn: row.tryOns[0] ? await toTryOn(row.tryOns[0], this.storage) : null,
    };
  }

  /** The picked items, all owned, tagged and ready; anything else is a 400. */
  private async loadAnchors(userId: string, ids: string[]): Promise<(ItemModel & { category: Category })[]> {
    const unique = [...new Set(ids)];
    const items = await this.prisma.item.findMany({ where: { id: { in: unique }, userId } });
    if (items.length !== unique.length) throw new NotFoundException('Some picked items were not found');
    const untagged = items.filter((i) => i.category === null);
    if (untagged.length > 0) throw new BadRequestException('Some picked items have no category yet; set one first');
    return items as (ItemModel & { category: Category })[];
  }

  /** An outfit made only of the given items, saved without a model call. */
  private async savePlain(
    userId: string,
    items: (ItemModel & { category: Category })[],
    options: { date: string; fill: FillMode; note?: string; saved?: boolean },
  ): Promise<OutfitRow & { requestId: string }> {
    const request = await this.prisma.outfitRequest.create({
      data: {
        userId,
        mode: 'ANCHORED',
        note: options.note,
        anchorIds: items.map((i) => i.id),
        fill: options.fill,
        targetDate: new Date(options.date),
        usedModel: false,
        outfits: {
          create: {
            userId,
            reason: 'Picked by you',
            saved: options.saved ?? false,
            items: { create: items.map((i) => ({ itemId: i.id, slot: SLOT_FOR_CATEGORY[i.category], pinned: true })) },
          },
        },
      },
      include: { outfits: { include: OUTFIT_INCLUDE } },
    });
    return request.outfits[0];
  }

  /** Phone location first, else the profile city, else no weather. */
  private async placeFor(userId: string, location?: { latitude: number; longitude: number }): Promise<Place | null> {
    if (location) return { name: 'Your location', ...location };
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { city: true } });
    return user?.city ? this.weather.geocode(user.city) : null;
  }

  /**
   * The hard filters (spec: "hard rules applied as DB filters"): the model
   * never sees an item the user excluded, so it can't pick one.
   */
  private async findCandidates(
    userId: string,
    ctx: {
      date: string;
      latitude: number | null;
      weather: WeatherSummary | null;
      profile: { avoidColors: string[]; neverItemIds: string[]; minFormality: number | null; maxFormality: number | null } | null;
      anchors: ItemModel[];
      anchorSlots: Set<Slot>;
      includeRecentlyWorn: boolean;
    },
  ): Promise<ItemModel[]> {
    const and: Prisma.ItemWhereInput[] = [];

    // Weather beats the calendar when there is a forecast: a warm December
    // day abroad shouldn't force winter clothes.
    if (ctx.weather) {
      const { min, max } = warmthRange(ctx.weather);
      and.push({
        OR: [{ category: { notIn: WARMTH_CATEGORIES } }, { warmth: null }, { warmth: { gte: min, lte: max } }],
      });
    } else {
      const season = seasonFor(ctx.date, ctx.latitude);
      and.push({ OR: [{ seasons: { isEmpty: true } }, { seasons: { has: season } }] });
    }

    const profile = ctx.profile;
    if (profile?.avoidColors.length) and.push({ NOT: { colors: { hasSome: profile.avoidColors } } });
    if (profile && (profile.minFormality !== null || profile.maxFormality !== null)) {
      and.push({
        OR: [{ formality: null }, { formality: { gte: profile.minFormality ?? 1, lte: profile.maxFormality ?? 5 } }],
      });
    }
    if (!ctx.includeRecentlyWorn) {
      const cutoff = new Date(Date.now() - RECENTLY_WORN_DAYS * 24 * 60 * 60 * 1000);
      and.push({ OR: [{ lastWornAt: null }, { lastWornAt: { lt: cutoff } }] });
    }

    const items = await this.prisma.item.findMany({
      where: {
        userId,
        status: 'READY',
        category: { not: null, notIn: blockedCategories(ctx.anchorSlots) },
        id: { notIn: [...(profile?.neverItemIds ?? []), ...ctx.anchors.map((a) => a.id)] },
        AND: and,
      },
    });

    // Shuffle, then cap per category: a big wardrobe stays affordable, and
    // "regenerate" sees a different selection each time.
    const byCategory = new Map<string, ItemModel[]>();
    for (const item of shuffle(items)) {
      const list = byCategory.get(item.category!) ?? [];
      if (list.length < MAX_CANDIDATES_PER_CATEGORY) list.push(item);
      byCategory.set(item.category!, list);
    }
    return [...byCategory.values()].flat();
  }
}

/** The text the outfit model reads. Stable parts first (see prompts.ts). */
function buildContext(c: {
  profile: { summary: string | null; rawText: string; favColors: string[]; fit: string | null } | null;
  date: string;
  weather: WeatherSummary | null;
  mode: GenerateOutfitsRequest['mode'];
  prompt?: string;
  note?: string;
  count: number;
  maxMissing: number;
  anchors: ItemModel[];
  candidates: ItemModel[];
}): string {
  const lines: string[] = [];
  const style = c.profile?.summary ?? (c.profile?.rawText ? c.profile.rawText.slice(0, RAW_PROFILE_MAX_CHARS) : null);
  lines.push(`Style profile: ${style ?? 'none given'}`);
  if (c.profile?.favColors.length) lines.push(`Favorite colors: ${c.profile.favColors.join(', ')}`);
  if (c.profile?.fit) lines.push(`Preferred fit: ${c.profile.fit}`);

  const weekday = new Date(`${c.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  lines.push('', `Date: ${c.date} (${weekday})`);
  lines.push(
    c.weather
      ? `Weather: ${c.weather.tempMinC} to ${c.weather.tempMaxC} C, ${c.weather.description}` +
          (c.weather.precipitationChance !== null ? `, ${c.weather.precipitationChance}% chance of precipitation` : '')
      : 'Weather: unknown',
  );
  const occasion =
    c.mode === 'PROMPT' ? c.prompt : c.mode === 'ANCHORED' ? 'complete an outfit around the pinned items' : 'everyday outfit for this day';
  lines.push(`Occasion: ${occasion}`);
  if (c.note) lines.push(`Note: ${c.note}`);
  lines.push(`Outfits wanted: ${c.count}`, `Missing pieces allowed per outfit: ${c.maxMissing}`);

  if (c.anchors.length > 0) {
    lines.push('', 'Pinned items (in every outfit):', ...c.anchors.map(candidateLine));
  }
  lines.push('', 'Candidates:', ...c.candidates.map(candidateLine));
  return lines.join('\n');
}

/** One compact line per item: id|category|subcategory|colors|style|f|w. */
function candidateLine(item: ItemModel): string {
  return [
    item.id,
    item.category,
    item.subcategory ?? '',
    item.colors.join(' '),
    item.style.join(' '),
    item.formality ? `f${item.formality}` : '',
    item.warmth ? `w${item.warmth}` : '',
  ].join('|');
}

function describeGaps(available: Set<Slot>): string {
  const gaps: string[] = [];
  if (!available.has('SHOES')) gaps.push('no shoes');
  if (!available.has('ONE_PIECE') && !available.has('TOP')) gaps.push('no tops');
  if (!available.has('ONE_PIECE') && !available.has('BOTTOM')) gaps.push('no bottoms');
  return gaps.join(', ') || 'too few items';
}

function shuffle<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

