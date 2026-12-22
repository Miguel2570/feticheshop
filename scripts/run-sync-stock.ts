// scripts/run-sync-stock.ts
import "dotenv/config";
import { syncStock } from "../src/lib/sync/sync-stock";

async function main() {
  console.log("🚀 A iniciar sincronização de stock...\n");
  
  const inicio = Date.now();

  try {
    const result = await syncStock();

    console.log("\n========================================");
    console.log("📊 RESUMO DA SINCRONIZAÇÃO DE STOCK");
    console.log("========================================");
    console.log(`✅ Sucesso:             ${result.success ? "Sim" : "Não"}`);
    console.log(`⏱️  Duração:             ${((Date.now() - inicio) / 1000).toFixed(2)}s`);
    console.log(`📄 Páginas processadas: ${result.pagesProcessed}`);
    console.log(`📦 Items processados:   ${result.itemsProcessed}`);
    console.log(`🔄 Produtos atualizados:${result.productsUpdated}`);
    console.log(`📧 Notificações:        ${result.notificationsSent}`);
    console.log(`❌ Erros:               ${result.errors}`);
    if (result.message) {
      console.log(`⚠️  Mensagem:            ${result.message}`);
    }
    console.log("========================================\n");

    if (!result.success) {
      process.exit(1);
    }
  } catch (error) {
    console.error("❌ Erro fatal no script de sync:", error);
    process.exit(1);
  }
}

main();