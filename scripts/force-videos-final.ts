import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const API = process.env.DREAMLOVE_API_URL!;
const USER = process.env.DREAMLOVE_USERNAME!;
const PASS = process.env.DREAMLOVE_PASSWORD!;

const BATCH_SIZE = 20;

type DreamloveImage = {
  image?: {
    relatedVideo?: string | null;
    files?: Array<{ url: string }>;
  };
};

async function forceVideosFinal() {
  const loginRes = await fetch(`${API}/login_check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USER, password: PASS }),
  });
  const { token } = await loginRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  const produtos = await prisma.product.findMany({
    where: { 
      dreamloveId: { not: null },
      images: { some: {} } 
    },
    select: { id: true, dreamloveId: true, name: true },
  });

  console.log(`A processar ${produtos.length} produtos...\n`);

  let videosAdicionados = 0;
  let processados = 0;

  for (let i = 0; i < produtos.length; i += BATCH_SIZE) {
    const batch = produtos.slice(i, i + BATCH_SIZE);
    processados += batch.length;

    if (processados % 1000 === 0) {
      console.log(`A processar... ${processados}/${produtos.length}`);
    }

    await Promise.all(
      batch.map(async (p) => {
        try {
          const res = await fetch(`${API}/products/${p.dreamloveId}`, { headers });
          if (!res.ok) return;

          const data = await res.json();
          const apiImages: DreamloveImage[] = data.images || [];

          let videoUrl: string | null = null;

          // Percorre todas as imagens à procura de um vídeo
          for (const item of apiImages) {
            const rawVideo = item.image?.relatedVideo;
            
            if (rawVideo && typeof rawVideo === "string") {
              // 1. Tenta extrair o link de um iframe (src="...")
              const iframeMatch = rawVideo.match(/src="([^"]+)"/);
              if (iframeMatch && iframeMatch[1]) {
                videoUrl = iframeMatch[1].replace(/&amp;/g, "&");
                break;
              }
              
              // 2. Se não for iframe, pode ser o link direto (Vimeo, YouTube, etc.)
              const urlMatch = rawVideo.match(/(https?:\/\/[^\s"']+)/);
              if (urlMatch && urlMatch[1]) {
                videoUrl = urlMatch[1].replace(/&amp;/g, "&");
                break;
              }
            }
          }

          if (videoUrl) {
            // Associa o vídeo à primeira imagem do produto
            const targetImage = await prisma.productImage.findFirst({
              where: { productId: p.id },
              orderBy: { position: "asc" },
            });

            if (targetImage) {
              await prisma.productImage.update({
                where: { id: targetImage.id },
                data: { videoUrl },
              });
              videosAdicionados++;
              console.log(`🎬 Vídeo adicionado a: ${p.name}`);
            }
          }
        } catch (error) {
          // Ignora erros individuais
        }
      })
    );
  }

  console.log("\n═══════════════════════════════════════════");
  console.log("✅ CONCLUÍDO");
  console.log(`Produtos processados:  ${processados}`);
  console.log(`Vídeos adicionados:    ${videosAdicionados}`);
  console.log("═══════════════════════════════════════════");
}

forceVideosFinal().catch(console.error).finally(() => prisma.$disconnect());