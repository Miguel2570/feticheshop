import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const API = process.env.DREAMLOVE_API_URL!;
const USER = process.env.DREAMLOVE_USERNAME!;
const PASS = process.env.DREAMLOVE_PASSWORD!;

// ===== Configuração =====
const MAX_NEW_PER_RUN = Number.POSITIVE_INFINITY; // 👈 sem limite de produtos
const MAX_PAGES_PER_RUN = Number.POSITIVE_INFINITY; // 👈 sem limite de páginas
const BRAND_FILTER: string = ""; // "" = todas as marcas
const DRY_RUN = false; // true = só mostra o que falta, não cria nada

const PROGRESS_FILE = join(process.cwd(), ".sync-progress.json");

// ===== Tipos =====
type DreamloveProduct = {
  id?: number | string;
  name?: string;
  title?: string;
  description?: string | null;
  price?: number;
  salePrice?: number;
  oldPrice?: number | null;
  sku?: string | null;
  ean?: string | null;
  brand?: string | { name?: string } | null;
  manufacturer?: string | null;
  brandName?: string | null;
};

type DreamlovePage = {
  "hydra:member"?: DreamloveProduct[];
  "hydra:view"?: { "hydra:last"?: string };
  "hydra:totalItems"?: number;
};

type Progress = {
  startPage: number;
};

function lerProgresso(): Progress {
  if (existsSync(PROGRESS_FILE)) {
    try {
      return JSON.parse(readFileSync(PROGRESS_FILE, "utf-8")) as Progress;
    } catch {
      // ficheiro corrompido → recomeça
    }
  }
  return { startPage: 1 };
}

function gravarProgresso(p: Progress) {
  writeFileSync(PROGRESS_FILE, JSON.stringify(p, null, 2));
}

// ===== Obter nome da marca =====
function getBrandName(p: DreamloveProduct): string {
  const brand = p.brand;

  if (typeof brand === "string") return brand;
  if (brand && typeof brand === "object" && typeof brand.name === "string") {
    return brand.name;
  }
  if (typeof p.manufacturer === "string") return p.manufacturer;
  if (typeof p.brandName === "string") return p.brandName;
  return "";
}

async function main() {
  const inicio = Date.now();

  // 1. Login
  console.log("🔐 A iniciar sessão na Dreamlove...");

  const loginRes = await fetch(`${API}/login_check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USER, password: PASS }),
  });

  if (!loginRes.ok) throw new Error(`Erro no login: ${loginRes.status}`);

  const { token } = (await loginRes.json()) as { token: string };
  const headers = { Authorization: `Bearer ${token}` };

  console.log("✅ Login efetuado com sucesso.");

  // 2. IDs existentes
  console.log("\n🔍 A carregar IDs existentes...");

  const existentes = await prisma.product.findMany({
    select: { dreamloveId: true },
    where: { dreamloveId: { not: null } },
  });

  const idsExistentes = new Set<number>(
    existentes
      .map((p) => p.dreamloveId)
      .filter((id): id is number => id !== null),
  );

  console.log(`   ${idsExistentes.size} produtos já na BD.`);

  // 3. Descobrir última página
  console.log("\n📄 A consultar paginação...");

  const firstRes = await fetch(`${API}/products?page=1`, { headers });
  if (!firstRes.ok) {
    throw new Error(`Erro ao consultar primeira página: ${firstRes.status}`);
  }

  const firstData = (await firstRes.json()) as DreamlovePage;

  let ultimaPagina = 1;
  const lastLink = firstData["hydra:view"]?.["hydra:last"];

  if (lastLink) {
    const m = lastLink.match(/page=(\d+)/);
    if (m) ultimaPagina = Number(m[1]);
  } else if (firstData["hydra:totalItems"]) {
    ultimaPagina = Math.ceil(firstData["hydra:totalItems"] / 100);
  }

  // 4. Ler progresso
  const progresso = lerProgresso();
  const startPage = progresso.startPage;

  if (startPage > ultimaPagina) {
    console.log(
      `\n🎉 Já tinhas chegado ao fim (progresso guardado: página ${startPage}, última: ${ultimaPagina}).`,
    );
    console.log(
      "   Apaga o ficheiro .sync-progress.json para recomeçar do zero.",
    );
    await prisma.$disconnect();
    return;
  }

  console.log(`📄 Última página: ${ultimaPagina}`);
  console.log(
    `🚀 A partir da página ${startPage}, sem limite de produtos nem de páginas\n`,
  );

  // 5. Percorrer produtos
  let novos = 0;
  let jaTinha = 0;
  let ultimaPaginaProcessada = startPage - 1;

  for (let page = startPage; page <= ultimaPagina; page++) {
    if (novos >= MAX_NEW_PER_RUN) break;
    if (page - startPage >= MAX_PAGES_PER_RUN) break;

    console.log(`\n📦 A consultar página ${page}/${ultimaPagina}...`);

    const res = await fetch(`${API}/products?page=${page}`, { headers });

    if (!res.ok) {
      console.error(`❌ Erro ${res.status} na página ${page} — parar.`);
      break;
    }

    const data = (await res.json()) as DreamlovePage | DreamloveProduct[];
    const products: DreamloveProduct[] = Array.isArray(data)
      ? data
      : data["hydra:member"] ?? [];

    if (products.length === 0) {
      console.log("   Página sem produtos.");
      ultimaPaginaProcessada = page;
      gravarProgresso({ startPage: page + 1 });
      continue;
    }

    console.log(`   Encontrados ${products.length} produtos.`);

    for (const p of products) {
      if (novos >= MAX_NEW_PER_RUN) break;

      const dlId = Number(p.id);
      if (!dlId || !Number.isFinite(dlId)) continue;

      if (idsExistentes.has(dlId)) {
        jaTinha++;
        continue;
      }

      if (BRAND_FILTER) {
        const brandStr = getBrandName(p).toLowerCase();
        const filterStr = BRAND_FILTER.toLowerCase();
        if (!brandStr.includes(filterStr)) continue;
      }

      const nome = p.name || p.title || `Produto ${dlId}`;
      const slugBase = nome
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
      const slug = `${slugBase}-${dlId}`;

      if (DRY_RUN) {
        novos++;
        console.log(`🔎 Faltaria: ${nome} (ID: ${dlId})`);
        continue;
      }

      try {
        await prisma.product.create({
          data: {
            dreamloveId: dlId,
            name: nome,
            slug,
            description: p.description || null,
            price: p.price || p.salePrice || 0,
            comparePrice: p.oldPrice || null,
            stock: 0,
            status: "DRAFT",
            stockMode: "SUPPLIER",
            sku: p.sku || null,
            ean: p.ean || null,
            // ⚠️ Imagens, variantes e categorias ficam fora desta importação.
          },
        });

        idsExistentes.add(dlId);
        novos++;
        console.log(`✨ Importado: ${nome} (ID: ${dlId})`);
      } catch (err) {
        console.error(`❌ Erro ao criar ${dlId}:`, err);
      }
    }

    ultimaPaginaProcessada = page;

    // Se parou a meio desta página por atingir o limite, retoma NESTA página
    // (os já criados são saltados pelo Set, é barato).
    const pageCompleta = novos < MAX_NEW_PER_RUN;
    gravarProgresso({ startPage: pageCompleta ? page + 1 : page });
  }

  // 6. Resumo
  console.log("\n================ RESUMO ================");
  console.log(`Novos criados:       ${novos}`);
  console.log(`Já existiam:         ${jaTinha}`);
  console.log(`Última página vista: ${ultimaPaginaProcessada}`);
  console.log(`Duração:             ${Math.round((Date.now() - inicio) / 1000)}s`);

  const acabou = ultimaPaginaProcessada >= ultimaPagina;

  if (acabou) {
    console.log("\n🎉 Acabou! Todos os produtos foram verificados.");
    console.log(
      "   (Apaga .sync-progress.json para uma próxima passagem do zero.)",
    );
  } else {
    const proxima = lerProgresso().startPage;
    console.log(
      `\n👉 Ainda não acabou. Da próxima vez recomeça na página ${proxima}.`,
    );
    console.log("   Volta a correr o mesmo comando.");
  }

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error("❌ Erro fatal:", e);
  await prisma.$disconnect();
  process.exit(1);
});