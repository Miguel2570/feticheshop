// src/app/api/admin/products/[id]/images/upload/route.ts

import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/middleware/admin";

const MAX_SIZE = 10 * 1024 * 1024; // 10 MB por ficheiro
const ALLOWED = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function extFromMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "image/gif":
      return ".gif";
    case "image/avif":
      return ".avif";
    default:
      return ".bin";
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id: productId } = await params;

    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, name: true },
    });
    if (!product) {
      return NextResponse.json(
        { error: "Produto não encontrado" },
        { status: 404 }
      );
    }

    const form = await request.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Nenhum ficheiro recebido (campo 'files')" },
        { status: 400 }
      );
    }

    // Pasta destino: public/uploads/products/{productId}
    const uploadDir = path.join(
      process.cwd(),
      "public",
      "uploads",
      "products",
      productId
    );
    await mkdir(uploadDir, { recursive: true });

    const savedUrls: string[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (!ALLOWED.has(file.type)) {
        errors.push(`${file.name}: tipo não permitido (${file.type})`);
        continue;
      }
      if (file.size > MAX_SIZE) {
        errors.push(`${file.name}: demasiado grande (${file.size} bytes)`);
        continue;
      }

      const ext = extFromMime(file.type);
      const filename = `${randomUUID()}${ext}`;
      const dest = path.join(uploadDir, filename);

      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(dest, buffer);

      // URL pública servida pelo Next (public/ é servido na raiz)
      savedUrls.push(`/uploads/products/${productId}/${filename}`);
    }

    if (savedUrls.length === 0) {
      return NextResponse.json(
        { error: "Nenhum ficheiro válido", details: errors },
        { status: 400 }
      );
    }

    // Inserir na BD (mesma lógica do POST de URLs)
    const existing = await prisma.productImage.findMany({
      where: { productId },
      select: { position: true, isPrimary: true },
    });
    const nextPosition =
      existing.length > 0
        ? Math.max(...existing.map((e) => e.position)) + 1
        : 0;
    const hasPrimary = existing.some((e) => e.isPrimary);

    const created = await prisma.productImage.createMany({
      data: savedUrls.map((url, i) => ({
        productId,
        url,
        alt: product.name,
        position: nextPosition + i,
        isPrimary: !hasPrimary && i === 0,
        isHidden: false,
      })),
    });

    return NextResponse.json(
      {
        success: true,
        added: created.count,
        urls: savedUrls,
        errors: errors.length ? errors : undefined,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Erro ao fazer upload" },
      { status: 500 }
    );
  }
}