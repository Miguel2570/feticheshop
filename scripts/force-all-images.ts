import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const API = process.env.DREAMLOVE_API_URL!;
const USER = process.env.DREAMLOVE_USERNAME!;
const PASS = process.env.DREAMLOVE_PASSWORD!;

type DreamloveImageFile = { url: string; dimensions?: string; };
type DreamloveImage = { order: number; main: boolean; image?: { files?: DreamloveImageFile[]; }; };

async function forceAllImages() {
  console.log("🔐 A fazer login na Dreamlove...");
  const loginRes = await fetch(`${API}/login_check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USER, password: PASS }),
  });
  const { token } = await loginRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  console.log("🔍 A procurar TODOS os produtos sem imagens...");
  
  // Vai buscar todos os produtos que não têm NENHUMA imagem
  const produtosSemImagem = await prisma.product.findMany({
    where: {
      dreamloveId: { not: null },
      images: { none: {} },
    },
    select: { id: true, dreamloveId: true, name: true },
  });

  console.log(`Encontrados ${produtosSemImagem.length} produtos sem imagens. A processar...\n`);

  let imagensAdicionadas = 0;
  let semImagensNaDreamlove = 0;

  for (let i = 0; i < produtosSemImagem.length; i++) {
    const p = produtosSemImagem[i];
    
    if (i % 100 === 0) {
      console.log(`A processar... ${i + 1}/${produtosSemImagem.length}`);
    }

    try {
      const res = await fetch(`${API}/products/${p.dreamloveId}`, { headers });
      if (!res.ok) continue;

      const data = await res.json();
      const apiImages: DreamloveImage[] = data.images || [];

      if (apiImages.length > 0) {
        const imagesToCreate = [];

        for (const item of apiImages) {
          const file = item.image?.files?.[0];
          if (!file || !file.url) continue;

          let width = null;
          let height = null;
          if (file.dimensions) {
            const parts = file.dimensions.split("x");
            if (parts.length === 2) {
              width = parseInt(parts[0], 10);
              height = parseInt(parts[1], 10);
            }
          }

          imagesToCreate.push({
            productId: p.id,
            url: file.url,
            alt: p.name,
            position: item.order,
            isPrimary: item.main,
            width,
            height,
          });
        }

        // Se nenhuma imagem for principal, marca a primeira
        if (imagesToCreate.length > 0 && !imagesToCreate.some(img => img.isPrimary)) {
          imagesToCreate[0].isPrimary = true;
        }

        if (imagesToCreate.length > 0) {
          await prisma.productImage.createMany({ data: imagesToCreate });
          imagensAdicionadas += imagesToCreate.length;
          console.log(`🖼️  ${p.name} — +${imagesToCreate.length} imagens`);
        }
      } else {
        semImagensNaDreamlove++;
        // Opcional: console.log(`⏭️  Sem imagens na Dreamlove: ${p.name}`);
      }

      // Marca como verificado para não repetir
      await prisma.product.update({
        where: { id: p.id },
        data: { lastImageCheck: new Date() },
      });

    } catch (err) {
      console.error(`❌ Erro no produto ${p.dreamloveId}:`, err);
    }
  }

  console.log("\n═══════════════════════════════════════════");
  console.log("✅ CONCLUÍDO");
  console.log(`Produtos processados:    ${produtosSemImagem.length}`);
  console.log(`Imagens adicionadas:     ${imagensAdicionadas}`);
  console.log(`Sem imagens na Dreamlove:${semImagensNaDreamlove}`);
  console.log("═══════════════════════════════════════════");
}

forceAllImages().catch(console.error).finally(() => prisma.$disconnect());