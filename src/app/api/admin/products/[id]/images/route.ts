// src/app/api/admin/products/[id]/images/route.ts

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/middleware/admin";

// GET - listar imagens do produto
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await params;

    const images = await prisma.productImage.findMany({
      where: { productId: id },
      orderBy: { position: "asc" },
    });

    return NextResponse.json(images);
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Erro ao buscar imagens" },
      { status: 500 }
    );
  }
}

// PATCH - atualizar imagem (isPrimary, position, alt, isHidden)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await params;
    const body = await request.json();
    const { imageId, isPrimary, position, alt, isHidden } = body;

    if (!imageId) {
      return NextResponse.json(
        { error: "imageId é obrigatório" },
        { status: 400 }
      );
    }

    // Se está a definir como principal, remover principal das outras
    if (isPrimary === true) {
      await prisma.productImage.updateMany({
        where: { productId: id },
        data: { isPrimary: false },
      });
    }

    const image = await prisma.productImage.update({
      where: { id: imageId },
      data: {
        ...(isPrimary !== undefined && { isPrimary }),
        ...(position !== undefined && { position }),
        ...(alt !== undefined && { alt }),
        ...(isHidden !== undefined && { isHidden }),   // ← NOVO
      },
    });

    return NextResponse.json(image);
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Erro ao atualizar imagem" },
      { status: 500 }
    );
  }
}

// DELETE - remover imagem
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await params;
    const body = await request.json();
    const { imageId } = body;

    if (!imageId) {
      return NextResponse.json(
        { error: "imageId é obrigatório" },
        { status: 400 }
      );
    }

    const image = await prisma.productImage.findFirst({
      where: { id: imageId, productId: id },
    });

    if (!image) {
      return NextResponse.json(
        { error: "Imagem não encontrada" },
        { status: 404 }
      );
    }

    await prisma.productImage.delete({
      where: { id: imageId },
    });

    // Se era a principal, definir outra como principal (que não esteja escondida)
    if (image.isPrimary) {
      const nextImage = await prisma.productImage.findFirst({
        where: { productId: id, isHidden: false },   // ← ignora escondidas
        orderBy: { position: "asc" },
      });

      if (nextImage) {
        await prisma.productImage.update({
          where: { id: nextImage.id },
          data: { isPrimary: true },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Erro ao remover imagem" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await params;
    const body = await request.json();
    const { urls, alt } = body as { urls?: unknown; alt?: unknown };

    if (!Array.isArray(urls) || urls.length === 0) {
      return NextResponse.json(
        { error: "urls é obrigatório (array de strings)" },
        { status: 400 }
      );
    }

    const validUrls = urls
      .filter((u): u is string => typeof u === "string")
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//.test(u));

    if (validUrls.length === 0) {
      return NextResponse.json(
        { error: "Nenhum URL válido (http/https)" },
        { status: 400 }
      );
    }

    const product = await prisma.product.findUnique({
      where: { id },
      select: { id: true, name: true },
    });

    if (!product) {
      return NextResponse.json(
        { error: "Produto não encontrado" },
        { status: 404 }
      );
    }

    const existing = await prisma.productImage.findMany({
      where: { productId: id },
      select: { position: true, isPrimary: true },
    });

    const nextPosition =
      existing.length > 0
        ? Math.max(...existing.map((e) => e.position)) + 1
        : 0;
    const hasPrimary = existing.some((e) => e.isPrimary);

    const created = await prisma.productImage.createMany({
      data: validUrls.map((url, i) => ({
        productId: id,
        url,
        alt: typeof alt === "string" && alt.trim() ? alt.trim() : product.name,
        position: nextPosition + i,
        isPrimary: !hasPrimary && i === 0,
        isHidden: false,
      })),
    });

    return NextResponse.json(
      { success: true, added: created.count },
      { status: 201 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Erro ao adicionar imagens" },
      { status: 500 }
    );
  }
}