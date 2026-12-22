// scripts/sync-missing-costs.ts
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const API = process.env.DREAMLOVE_API_URL!;
const USER = process.env.DREAMLOVE_USERNAME!;
const PASS = process.env.DREAMLOVE_PASSWORD!;

// Função para esperar X milissegundos
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(
  url: string,
  headers: Record<string, string>,
  retries = 3
) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { headers });
      if (res.ok) return res;

      // Se for 429 (Rate Limit) ou 5xx (Erro do servidor), espera e tenta de novo
      if (res.status === 429 || res.status >= 500) {
        console.log(
          `   ⏳ Rate limit / erro servidor (${res.status}). A tentar novamente em ${
            (i + 1) * 2
          }s...`
        );
        await sleep((i + 1) * 2000);
        continue;
      }

      // Se for 404 (não encontrado), não vale a pena tentar de novo
      return res;
    } catch (err) {
      if (i === retries - 1) throw err;
      await sleep(2000);
    }
  }
  throw new Error("Máximo de tentativas excedido");
}

async function main() {
  console.log("🔍 A procurar produtos sem preço de custo...");

  // 1. Login na Dreamlove
  const loginRes = await fetch(`${API}/login_check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USER, password: PASS }),
  });
  const { token } = await loginRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  // 2. Buscar os produtos na BD que têm Dreamlove ID mas não têm custo
  const produtos = await prisma.product.findMany({
    where: {
      dreamloveId: { not: null },
      OR: [{ costPrice: null }, { costPrice: { lte: 0 } }],
    },
    select: { id: true, dreamloveId: true, name: true },
  });

  console.log(`📊 Encontrados ${produtos.length} produtos sem custo.\n`);

  let atualizados = 0;
  let erros = 0;

  for (let i = 0; i < produtos.length; i++) {
    const p = produtos[i];
    if (!p.dreamloveId) continue;

    try {
      // 3. Vai buscar os dados do produto à Dreamlove (com retry)
      const res = await fetchWithRetry(
        `${API}/products/${p.dreamloveId}`,
        headers
      );

      if (!res.ok) {
        console.log(
          `❌ Erro ${res.status} na API para ${p.name} (ID: ${p.dreamloveId})`
        );
        erros++;
        continue;
      }

      const data = await res.json();

      // 4. Descobre o preço de custo (ajusta o campo se a API devolver outro nome)
      const custo = data.costPrice || data.wholesalePrice || data.price;

      if (custo && custo > 0) {
        await prisma.product.update({
          where: { id: p.id },
          data: { costPrice: Number(custo) },
        });
        atualizados++;
        console.log(`✅ [${i + 1}/${produtos.length}] ${p.name} -> €${custo}`);
      } else {
        console.log(`⚠️ API não devolveu custo válido para: ${p.name}`);
      }

      // 5. Pausa de 300ms para não bloquear a API
      await sleep(600);
    } catch (err) {
      // ✅ CORRIGIDO: usar unknown + instanceof Error
      const message = err instanceof Error ? err.message : String(err);
      console.error(`❌ Erro fatal em ${p.name}:`, message);
      erros++;
    }
  }

  console.log("\n========================================");
  console.log(`✅ Atualizados: ${atualizados}`);
  console.log(`❌ Erros restantes: ${erros}`);
  console.log("========================================\n");
}

main().finally(() => prisma.$disconnect());