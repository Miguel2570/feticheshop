// scripts/hide-all-drafts.ts
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// ⚠️ SEGURANÇA: true = só mostra o que faria | false = aplica a alteração
const DRY_RUN: boolean = false; 

async function main() {
  console.log("🔍 A contar produtos em rascunho...\n");

  const totalDrafts = await prisma.product.count({
    where: { status: "DRAFT", deletedAt: null },
  });

  console.log(`📊 Existem ${totalDrafts} produtos em DRAFT na base de dados.`);

  if (totalDrafts === 0) {
    console.log("✅ Não há produtos em rascunho para esconder.");
    return;
  }

  if (DRY_RUN) {
    console.log("\n[DRY RUN] Muda DRY_RUN para false no código para aplicar a alteração.");
    return;
  }

  console.log(`\n🔄 A passar todos os ${totalDrafts} produtos de DRAFT para HIDDEN...`);

  const result = await prisma.product.updateMany({
    where: { status: "DRAFT", deletedAt: null },
    data: { status: "HIDDEN" },
  });

  console.log(`\n✅ Sucesso! ${result.count} produtos passaram para HIDDEN.`);
}

main()
  .catch((e) => {
    console.error("❌ Erro:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());