// scripts/sync-missing-brands.ts
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const API = process.env.DREAMLOVE_API_URL!;
const USER = process.env.DREAMLOVE_USERNAME!;
const PASS = process.env.DREAMLOVE_PASSWORD!;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function slugify(text: string) {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

async function fetchWithRetry(url: string, headers: Record<string, string>, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { headers });
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        await sleep((i + 1) * 2000);
        continue;
      }
      return res;
    } catch (err) {
      if (i === retries - 1) throw err;
      await sleep(2000);
    }
  }
  throw new Error("Máximo de tentativas excedido");
}

async function main() {
  console.log("🔍 A procurar produtos da Dreamlove sem marca...");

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
      brandId: null,
    },
    select: { id: true, dreamloveId: true, name: true },
  });

  console.log(`📊 Encontrados ${produtos.length} produtos sem marca.\n`);

  let atualizados = 0;
  let marcasCriadas = 0;
  let erros = 0;

  for (let i = 0; i < produtos.length; i++) {
    const p = produtos[i];
    if (!p.dreamloveId) continue;

    try {
      const res = await fetchWithRetry(`${API}/products/${p.dreamloveId}`, headers);
      
      if (!res.ok) {
        console.log(`❌ Erro ${res.status} na API para ${p.name}`);
        erros++;
        continue;
      }

      const data = await res.json();
      
      let brandName: string | null = null;
      let brandDreamloveId: number | null = null;

      // --- EXTRAÇÃO ROBUSTA DA MARCA ---
      // A Dreamlove pode devolver a marca de várias formas:
      
      // Caso 1: Objeto completo { id: 1136, name: "INTIMATELINE" }
      if (typeof data.brand === "object" && data.brand !== null) {
        brandName = data.brand.name || null;
        brandDreamloveId = data.brand.id ? Number(data.brand.id) : null;
      } 
      // Caso 2: String direta "INTIMATELINE"
      else if (typeof data.brand === "string" && !data.brand.startsWith("/")) {
        brandName = data.brand;
      }
      // Caso 3: Rota (IRI) "/api/brands/1136"
      else if (typeof data.brand === "string" && data.brand.startsWith("/")) {
        const match = data.brand.match(/\/(\d+)$/);
        if (match) brandDreamloveId = Number(match[1]);
      }
      // Caso 4: Outros campos comuns
      else if (data.manufacturer) {
        brandName = typeof data.manufacturer === "string" ? data.manufacturer : data.manufacturer.name;
      }

      // Se só temos o ID da Dreamlove (rota), tentamos encontrar a marca na BD por esse ID
      if (!brandName && brandDreamloveId) {
        const existingBrand = await prisma.brand.findUnique({
          where: { dreamloveId: brandDreamloveId }
        });
        if (existingBrand) {
          brandName = existingBrand.name;
        }
      }

      // Se ainda não temos o nome, não conseguimos avançar
      if (!brandName || brandName.trim() === "") {
        console.log(`⚠️ API não devolveu nome de marca para: ${p.name} (ID: ${p.dreamloveId})`);
        erros++;
        continue;
      }

      brandName = brandName.trim();
      const brandSlug = slugify(brandName);

      // 1. Procurar a marca na BD por Nome OU por Dreamlove ID
      let brand = await prisma.brand.findFirst({
        where: {
          OR: [
            { name: { equals: brandName, mode: "insensitive" } },
            ...(brandDreamloveId ? [{ dreamloveId: brandDreamloveId }] : [])
          ]
        }
      });

      // 2. Se não existe, cria a marca
      if (!brand) {
        let finalSlug = brandSlug;
        let slugExists = await prisma.brand.findUnique({ where: { slug: finalSlug } });
        
        // Se o slug colidir, adiciona um sufixo numérico
        let counter = 1;
        while (slugExists) {
          finalSlug = `${brandSlug}-${counter}`;
          slugExists = await prisma.brand.findUnique({ where: { slug: finalSlug } });
          counter++;
        }

        brand = await prisma.brand.create({
          data: {
            name: brandName,
            slug: finalSlug,
            dreamloveId: brandDreamloveId,
          }
        });
        marcasCriadas++;
        console.log(`✨ Nova marca criada: ${brandName}`);
      }

      // 3. Associa o produto à marca
      await prisma.product.update({
        where: { id: p.id },
        data: { brandId: brand.id },
      });

      atualizados++;
      console.log(`✅ [${i + 1}/${produtos.length}] ${p.name} -> ${brand.name}`);

      await sleep(400);
      
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`❌ Erro em ${p.name}:`, message);
      erros++;
    }
  }

  console.log("\n========================================");
  console.log(`✅ Produtos atualizados: ${atualizados}`);
  console.log(`✨ Marcas novas criadas: ${marcasCriadas}`);
  console.log(`❌ Erros restantes:      ${erros}`);
  console.log("========================================\n");
}

main().finally(() => prisma.$disconnect());