-- CreateEnum
CREATE TYPE "Category" AS ENUM ('top', 'bottom', 'outerwear', 'shoes', 'accessory');

-- CreateEnum
CREATE TYPE "Season" AS ENUM ('spring', 'summer', 'autumn', 'winter', 'all_season');

-- CreateTable
CREATE TABLE "ClothingItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "color" TEXT NOT NULL,
    "season" "Season",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClothingItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClothingItem_createdAt_idx" ON "ClothingItem"("createdAt");
